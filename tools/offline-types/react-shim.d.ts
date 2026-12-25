// Stand-ins for @types/react and @types/react-dom, used only to type-check this
// project without installing them. With the real packages installed (npm install)
// this file is not used: `npm run typecheck` uses tsconfig.json.

type NativeMouseEvent = MouseEvent;
type NativePointerEvent = PointerEvent;
type NativeKeyboardEvent = KeyboardEvent;
type NativeFocusEvent = FocusEvent;
type NativeDragEvent = DragEvent;
type NativeWheelEvent = WheelEvent;
type NativeUIEvent = UIEvent;
type NativeClipboardEvent = ClipboardEvent;

declare module 'react' {
  export type Key = string | number | bigint;
  export type ReactNode =
    | ReactElement
    | string
    | number
    | bigint
    | boolean
    | null
    | undefined
    | Iterable<ReactNode>;
  export interface ReactElement<P = any, T = any> {
    type: T;
    props: P;
    key: Key | null;
  }
  export type FC<P = {}> = (props: P) => ReactNode;
  export type ComponentType<P = {}> = FC<P>;
  export type PropsWithChildren<P = {}> = P & { children?: ReactNode };
  export type Dispatch<A> = (value: A) => void;
  export type SetStateAction<S> = S | ((previous: S) => S);
  export interface RefObject<T> {
    current: T;
  }
  export type MutableRefObject<T> = RefObject<T>;
  export type RefCallback<T> = (instance: T | null) => void | (() => void);
  export type Ref<T> = RefCallback<T> | RefObject<T | null> | null;
  export interface Context<T> {
    Provider: FC<{ value: T; children?: ReactNode }>;
    Consumer: FC<{ children: (value: T) => ReactNode }>;
  }
  export type ComponentProps<T extends string> = JSX.IntrinsicElements[T];
  export type CSSProperties = { [property: string]: string | number | undefined | null };

  export function useState<S>(initial: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useState<S = undefined>(): [S | undefined, Dispatch<SetStateAction<S | undefined>>];
  export function useRef<T>(initial: T): RefObject<T>;
  export function useRef<T>(initial: T | null): RefObject<T | null>;
  export function useRef<T = undefined>(): RefObject<T | undefined>;
  export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useLayoutEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useMemo<T>(factory: () => T, deps: readonly unknown[]): T;
  export function useCallback<T extends (...args: any[]) => any>(callback: T, deps: readonly unknown[]): T;
  export function useId(): string;
  export function useDeferredValue<T>(value: T): T;
  export function useSyncExternalStore<S>(
    subscribe: (onChange: () => void) => () => void,
    getSnapshot: () => S,
    getServerSnapshot?: () => S,
  ): S;
  export function createContext<T>(initial: T): Context<T>;
  export function useContext<T>(context: Context<T>): T;
  export function memo<P>(component: FC<P>): FC<P>;
  export function lazy<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>): T;
  export const Suspense: FC<{ fallback?: ReactNode; children?: ReactNode }>;
  export class Component<P = {}, S = {}> {
    constructor(props: P);
    props: Readonly<P> & { children?: ReactNode };
    state: Readonly<S>;
    setState(state: Partial<S> | ((previous: S) => Partial<S>)): void;
    render(): ReactNode;
    componentDidCatch?(error: Error, info: { componentStack?: string | null }): void;
  }
  export function startTransition(callback: () => void): void;
  export const Fragment: FC<{ children?: ReactNode }>;
  export const StrictMode: FC<{ children?: ReactNode }>;

  export interface SyntheticEvent<T = Element, E = Event> {
    nativeEvent: E;
    currentTarget: EventTarget & T;
    target: EventTarget & Element;
    type: string;
    bubbles: boolean;
    defaultPrevented: boolean;
    timeStamp: number;
    preventDefault(): void;
    stopPropagation(): void;
  }
  export interface MouseEvent<T = Element, E = NativeMouseEvent> extends SyntheticEvent<T, E> {
    clientX: number;
    clientY: number;
    pageX: number;
    pageY: number;
    button: number;
    buttons: number;
    detail: number;
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
  }
  export interface PointerEvent<T = Element> extends MouseEvent<T, NativePointerEvent> {
    pointerId: number;
    pointerType: string;
    isPrimary: boolean;
  }
  export interface KeyboardEvent<T = Element> extends SyntheticEvent<T, NativeKeyboardEvent> {
    key: string;
    code: string;
    repeat: boolean;
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
  }
  export interface ChangeEvent<T = Element> extends SyntheticEvent<T> {
    target: EventTarget & T;
  }
  export interface FormEvent<T = Element> extends SyntheticEvent<T> {}
  export interface FocusEvent<T = Element> extends SyntheticEvent<T, NativeFocusEvent> {
    target: EventTarget & T;
    relatedTarget: (EventTarget & Element) | null;
  }
  export interface DragEvent<T = Element> extends MouseEvent<T, NativeDragEvent> {
    dataTransfer: DataTransfer;
  }
  export interface WheelEvent<T = Element> extends MouseEvent<T, NativeWheelEvent> {
    deltaX: number;
    deltaY: number;
  }
  export interface UIEvent<T = Element> extends SyntheticEvent<T, NativeUIEvent> {}
  export interface ClipboardEvent<T = Element> extends SyntheticEvent<T, NativeClipboardEvent> {
    clipboardData: DataTransfer;
  }

  type Handler<E> = (event: E) => void;
  export interface DOMAttributes<T> {
    children?: ReactNode;
    onClick?: Handler<MouseEvent<T>>;
    onDoubleClick?: Handler<MouseEvent<T>>;
    onContextMenu?: Handler<MouseEvent<T>>;
    onMouseDown?: Handler<MouseEvent<T>>;
    onMouseUp?: Handler<MouseEvent<T>>;
    onMouseEnter?: Handler<MouseEvent<T>>;
    onMouseLeave?: Handler<MouseEvent<T>>;
    onMouseMove?: Handler<MouseEvent<T>>;
    onPointerDown?: Handler<PointerEvent<T>>;
    onPointerUp?: Handler<PointerEvent<T>>;
    onPointerMove?: Handler<PointerEvent<T>>;
    onPointerCancel?: Handler<PointerEvent<T>>;
    onPointerEnter?: Handler<PointerEvent<T>>;
    onPointerLeave?: Handler<PointerEvent<T>>;
    onLostPointerCapture?: Handler<PointerEvent<T>>;
    onKeyDown?: Handler<KeyboardEvent<T>>;
    onKeyUp?: Handler<KeyboardEvent<T>>;
    onChange?: Handler<ChangeEvent<T>>;
    onInput?: Handler<FormEvent<T>>;
    onSubmit?: Handler<FormEvent<T>>;
    onFocus?: Handler<FocusEvent<T>>;
    onBlur?: Handler<FocusEvent<T>>;
    onDragEnter?: Handler<DragEvent<T>>;
    onDragOver?: Handler<DragEvent<T>>;
    onDragLeave?: Handler<DragEvent<T>>;
    onDrop?: Handler<DragEvent<T>>;
    onWheel?: Handler<WheelEvent<T>>;
    onScroll?: Handler<UIEvent<T>>;
    onPaste?: Handler<ClipboardEvent<T>>;
    onLoad?: Handler<SyntheticEvent<T>>;
    onError?: Handler<SyntheticEvent<T>>;
    onAnimationEnd?: Handler<SyntheticEvent<T>>;
    onTransitionEnd?: Handler<SyntheticEvent<T>>;
  }

  export interface AriaAttributes {
    [key: `aria-${string}`]: string | number | boolean | undefined;
  }

  export interface HTMLAttributes<T> extends DOMAttributes<T>, AriaAttributes {
    className?: string;
    style?: CSSProperties;
    id?: string;
    title?: string;
    role?: string;
    tabIndex?: number;
    hidden?: boolean;
    draggable?: boolean;
    lang?: string;
    dir?: string;
    inert?: boolean;
    spellCheck?: boolean;
    ref?: Ref<T>;
    key?: Key;
    [key: `data-${string}`]: string | number | boolean | undefined;
  }

  export interface AllHTMLAttributes<T> extends HTMLAttributes<T> {
    accept?: string;
    alt?: string;
    autoComplete?: string;
    autoFocus?: boolean;
    autoPlay?: boolean;
    checked?: boolean;
    cols?: number;
    controls?: boolean;
    crossOrigin?: 'anonymous' | 'use-credentials' | '';
    disabled?: boolean;
    download?: string | boolean;
    height?: number | string;
    href?: string;
    htmlFor?: string;
    inputMode?: string;
    loop?: boolean;
    max?: number | string;
    maxLength?: number;
    min?: number | string;
    multiple?: boolean;
    muted?: boolean;
    name?: string;
    placeholder?: string;
    playsInline?: boolean;
    poster?: string;
    preload?: string;
    readOnly?: boolean;
    rel?: string;
    required?: boolean;
    rows?: number;
    src?: string;
    step?: number | string;
    target?: string;
    type?: string;
    value?: string | number;
    width?: number | string;
    wrap?: string;
  }

  export interface SVGAttributes<T> extends HTMLAttributes<T> {
    clipPath?: string;
    color?: string;
    cx?: number | string;
    cy?: number | string;
    d?: string;
    dominantBaseline?: string;
    fill?: string;
    fillOpacity?: number | string;
    fontFamily?: string;
    fontSize?: number | string;
    fontWeight?: number | string;
    height?: number | string;
    offset?: number | string;
    opacity?: number | string;
    points?: string;
    r?: number | string;
    rx?: number | string;
    ry?: number | string;
    stopColor?: string;
    stroke?: string;
    strokeDasharray?: string;
    strokeLinecap?: 'butt' | 'round' | 'square';
    strokeLinejoin?: 'miter' | 'round' | 'bevel';
    strokeOpacity?: number | string;
    strokeWidth?: number | string;
    textAnchor?: string;
    transform?: string;
    viewBox?: string;
    width?: number | string;
    x?: number | string;
    x1?: number | string;
    x2?: number | string;
    xmlns?: string;
    y?: number | string;
    y1?: number | string;
    y2?: number | string;
    [key: string]: any;
  }

  export namespace JSX {
    type Element = ReactElement;
    type ElementType = string | ((props: any) => ReactNode) | (new (props: any) => Component<any, any>);
    interface ElementChildrenAttribute {
      children: {};
    }
    interface IntrinsicAttributes {
      key?: Key;
    }
    interface IntrinsicElements {
      [tag: string]: AllHTMLAttributes<any> & SVGAttributes<any>;
    }
  }
}

declare module 'react/jsx-runtime' {
  import type { ReactElement, ReactNode, JSX as ReactJSX } from 'react';
  export namespace JSX {
    type Element = ReactJSX.Element;
    type ElementType = ReactJSX.ElementType;
    interface ElementChildrenAttribute extends ReactJSX.ElementChildrenAttribute {}
    interface IntrinsicAttributes extends ReactJSX.IntrinsicAttributes {}
    interface IntrinsicElements extends ReactJSX.IntrinsicElements {}
  }
  export function jsx(type: unknown, props: unknown, key?: unknown): ReactElement;
  export function jsxs(type: unknown, props: unknown, key?: unknown): ReactElement;
  export const Fragment: (props: { children?: ReactNode }) => ReactElement;
}

declare module 'react-dom/client' {
  import type { ReactNode } from 'react';
  export function createRoot(container: Element | DocumentFragment): {
    render(children: ReactNode): void;
    unmount(): void;
  };
}
