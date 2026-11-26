export interface PageHandle {
  el: HTMLElement;
  mount?: () => void;
  destroy?: () => void;
}
