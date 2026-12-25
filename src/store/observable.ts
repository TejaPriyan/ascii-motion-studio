import { useSyncExternalStore } from 'react';

/** A value that tells subscribers when it changes. Works with `useSyncExternalStore`. */
export class Observable<T> {
  private value: T;
  private listeners = new Set<() => void>();

  constructor(initial: T) {
    this.value = initial;
  }

  get = (): T => this.value;

  set(next: T): void {
    if (Object.is(next, this.value)) return;
    this.value = next;
    for (const listener of [...this.listeners]) listener();
  }

  update(change: (value: T) => T): void {
    this.set(change(this.value));
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}

export function useObservable<T>(source: Observable<T>): T {
  return useSyncExternalStore(source.subscribe, source.get, source.get);
}

/** Subscribe to one part of a value. `select` must return a primitive or an existing reference. */
export function useSelected<T, S>(source: Observable<T>, select: (value: T) => S): S {
  return useSyncExternalStore(
    source.subscribe,
    () => select(source.get()),
    () => select(source.get()),
  );
}
