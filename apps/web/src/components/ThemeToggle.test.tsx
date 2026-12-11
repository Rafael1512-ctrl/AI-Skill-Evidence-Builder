import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ThemeToggle } from './ThemeToggle.js';

describe('ThemeToggle', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.style.colorScheme = '';
  });

  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.style.colorScheme = '';
  });

  it('switches themes and saves the selected preference', () => {
    window.localStorage.setItem('aseb.theme-preference', 'dark');
    render(<ThemeToggle />);

    expect(screen.getByRole('button', { name: 'Aktifkan mode terang' })).toBeInTheDocument();
    expect(document.documentElement).toHaveClass('dark');

    fireEvent.click(screen.getByRole('button', { name: 'Aktifkan mode terang' }));

    expect(document.documentElement).toHaveClass('light');
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(window.localStorage.getItem('aseb.theme-preference')).toBe('light');
    expect(screen.getByRole('button', { name: 'Aktifkan mode gelap' })).toBeInTheDocument();
  });
});
