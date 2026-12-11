import { SENTINAL } from "./symbols.js";
import { callLifecycle } from "./lifecycle.js";
import { creationContextMap, injectableMetadata, readInjector } from "./metadata.js";
import {
  type ConstructableToken,
  type InjectionToken,
  isStaticToken,
  type Provider,
  type ProviderDef,
  type ProviderFactory,
} from "./provider.js";
import { ProviderStore } from "./provider-store.js";
import { injectableEl } from "./dom/injectable-el.js";

export interface InjectorOpts {
  name?: string | undefined;
  providers?: Iterable<Provider<any>> | undefined;
  parent?: Injector | undefined;
}

/**
 * Injectors create and store instances of services.
 * A service is any constructable class.
 * When calling Injector.inject, the injector will resolve as follows:
 *
 * 1. Do I have a cached instance locally?
 * 2. Do I have a local provider definition for the token?
 * 3. Do I have a parent? Check parent recursively for cached instances or providers.
 * 4. All clear, go ahead and construct and cache the requested service.
 * ```
 * RootInjector |--> InjectorA |--> InjectorB
 *                             |--> InjectorC
 *                             |--> InjectorD |--> InjectorE
 * ```
 * In the above tree, if InjectorE requests a service, it will navigate up to the RootInjector and cache.
 * If InjectorB then requests the same token, it will receive the same cached instance from RootInjector.
 *
 * Note: To optimize memory, classes decorated with `@injectable` share their parent injector
 * directly unless they declare local provider overrides or self-provisions.
 */
export class Injector {
  // keep track of instances. Key is InjectionToken or ProviderDef, value is the created instance.
  #instances = new WeakMap<InjectionToken<any> | ProviderDef<any>, any>();

  name?: string | undefined;
  parent?: Injector | undefined;
  providers: ProviderStore;

  constructor(opts?: InjectorOpts) {
    this.name = opts?.name;
    this.parent = opts?.parent;
    this.providers = new ProviderStore(opts?.providers);
    this.providers.set(Injector, { factory: () => this });
  }

  injectAll<T>(token: InjectionToken<T>, opts?: { singleton?: boolean }): T[] {
    return this.#injectAll(token, opts, []);
  }

  create<T>(
    token: InjectionToken<T>,
    opts?: {
      ignoreParent?: boolean | undefined;
      optional?: false | undefined;
    },
  ): T;
  create<T>(
    token: InjectionToken<T>,
    opts?: {
      ignoreParent?: boolean | undefined;
      optional?: boolean | undefined;
    },
  ): T | null;
  create<T>(
    token: InjectionToken<T>,
    opts?: {
      ignoreParent?: boolean | undefined;
      optional?: boolean | undefined;
    },
  ): T | null {
    return this.inject<T>(token, { ...opts, singleton: false });
  }

  // resolves and returns an instance of the requested service
  inject<T>(
    token: InjectionToken<T>,
    opts?: {
      ignoreParent?: boolean | undefined;
      singleton?: boolean | undefined;
      optional?: false | undefined;
    },
  ): T;
  inject<T>(
    token: InjectionToken<T>,
    opts?: {
      ignoreParent?: boolean | undefined;
      singleton?: boolean | undefined;
      optional?: boolean | undefined;
    },
  ): T | null;
  inject<T>(
    token: InjectionToken<T>,
    opts?: {
      ignoreParent?: boolean | undefined;
      singleton?: boolean | undefined;
      optional?: boolean | undefined;
    },
  ): T | null {
    const metadataKey = token[Symbol.metadata];

    if (opts?.singleton !== false && this.#instances.has(token)) {
      return this.#getCachedInstance<T>(token, metadataKey);
    }

    if (metadataKey) {
      const metadata = injectableMetadata.read(metadataKey);

      if (metadata?.service === false && opts?.singleton !== false) {
        throw new Error(
          `Token ${token.name} is marked as non-service and cannot be injected as a singleton. Please use create.`,
        );
      }
    }

    const [provider] = this.providers.get(token);

    if (provider) {
      return this.#resolveProvider<T>(token, provider, opts);
    }

    if (this.parent && opts?.ignoreParent !== true) {
      return this.parent.inject(token, opts);
    }

    const createOpts = { singleton: opts?.singleton !== false };

    if (isStaticToken(token)) {
      if (!token.factory) {
        if (opts?.optional === true) {
          return null;
        } else {
          throw new Error(`Provider not found for "${token.name}"`);
        }
      }

      return this.#createAndCache(token, token.factory, createOpts, token);
    }

    return this.#createAndCache(
      token,
      this.#construct(token, token[Symbol.metadata]),
      createOpts,
      token,
    );
  }

  clear(): void {
    this.#instances = new WeakMap();
  }

  #injectAll<T>(
    token: InjectionToken<T>,
    opts?: { singleton?: boolean },
    collection: T[] = [],
  ): T[] {
    const providers = this.providers.get(token);

    for (const provider of providers) {
      collection.push(this.#resolveProvider<T>(token, provider, { singleton: opts?.singleton }));
    }

    if (this.parent) {
      this.parent.#injectAll<T>(token, opts, collection);
    }

    return collection;
  }

  #resolveProvider<T>(
    token: InjectionToken<T>,
    provider: ProviderDef<T>,
    opts?: { singleton?: boolean | undefined },
  ): T {
    const metadata = token[Symbol.metadata];

    if (opts?.singleton !== false && this.#instances.has(provider)) {
      return this.#getCachedInstance<T>(provider, metadata);
    }

    const createOpts = { singleton: opts?.singleton !== false };

    if ("use" in provider) {
      const useMetadata = provider.use[Symbol.metadata];

      return this.#createAndCache<T>(
        provider,
        this.#construct(provider.use, useMetadata),
        createOpts,
        token,
      );
    }

    if ("factory" in provider) {
      return this.#createAndCache<T>(provider, provider.factory, createOpts, token);
    }

    if ("value" in provider) {
      return this.#createAndCache<T>(provider, () => provider.value, createOpts, token);
    }

    throw new Error(
      `Provider for ${token.name} found but is missing either 'use', 'factory', or 'value'`,
    );
  }

  #createAndCache<T>(
    cacheKey: InjectionToken<T> | ProviderDef<T>,
    factory: ProviderFactory<T>,
    opts: { singleton: boolean },
    token: InjectionToken<T>,
  ): T {
    const instance = factory(this);

    if (opts.singleton !== false) {
      this.#instances.set(cacheKey, instance);
    }

    /**
     * Only values that are objects are able to have associated injectors
     */
    const injector = readInjector(instance);

    if (!injector) {
      return instance;
    }

    /**
     * The onInjected and onCreated lifecycle hooks should be called after the parent is defined.
     * This ensures that services are initialized when the chain is settled.
     * This is required since the parent is set after the instance is constructed.
     */
    const metadata = token[Symbol.metadata];

    if (metadata && typeof instance === "object" && instance !== null) {
      callLifecycle(instance, injector, metadata, "created");
      callLifecycle(instance, injector, metadata, "injected");
    }

    return instance;
  }

  #getCachedInstance<T>(
    cacheKey: InjectionToken<T> | ProviderDef<T>,
    metadata: DecoratorMetadataObject | null,
  ): T {
    const instance = this.#instances.get(cacheKey);

    const injector = readInjector(instance);

    if (metadata) {
      callLifecycle(instance, injector ?? this, metadata, "injected");
    }

    return instance;
  }

  #construct<T>(
    ctor: ConstructableToken<T>,
    metadata: DecoratorMetadataObject | null,
  ): ProviderFactory<T> {
    return (injector) => {
      if (metadata) {
        // if there is metadata we set the current context so that all class and subclasses that are marked @injectable are able to be created
        creationContextMap.set({ injector, sentinal: SENTINAL });

        try {
          return new ctor();
        } finally {
          // Regardless of the status of the constructor we need to make sure we clear the context
          creationContextMap.clear();
        }
      }

      return new ctor();
    };
  }
}
