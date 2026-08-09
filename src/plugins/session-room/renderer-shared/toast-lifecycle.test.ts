// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountToastContainer } from './toast.jsx';

vi.mock('solid-js/web', () => ({
  render: (_component: unknown, element: Element) => {
    element.setAttribute('data-rendered', 'true');
    return vi.fn();
  },
}));

afterEach(() => {
  document.head.querySelectorAll('[data-kanade-toast-style]').forEach((node) => node.remove());
  document.getElementById('kanade-toast-root')?.remove();
});

describe('toast container lifecycle', () => {
  it('unmounts its Solid root and can be mounted again', () => {
    const dispose = mountToastContainer();
    expect(document.getElementById('kanade-toast-root')).not.toBeNull();

    dispose();
    expect(document.getElementById('kanade-toast-root')).toBeNull();

    const disposeAgain = mountToastContainer();
    expect(document.getElementById('kanade-toast-root')).not.toBeNull();
    disposeAgain();
  });

  it('keeps the shared root until its final owner releases it', () => {
    const disposeFirst = mountToastContainer();
    const disposeSecond = mountToastContainer();

    disposeFirst();
    expect(document.getElementById('kanade-toast-root')).not.toBeNull();

    disposeSecond();
    expect(document.getElementById('kanade-toast-root')).toBeNull();
  });
});
