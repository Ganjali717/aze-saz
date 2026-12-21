import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithApp } from '../../test/render';
import { ContactForm, SubmitMaterialForm } from './PublicForms';

describe('public forms', () => {
  it('material form: prototype fields, required consent, hidden honeypot, no send before Turnstile', () => {
    renderWithApp(<SubmitMaterialForm />);
    expect(screen.getByLabelText<HTMLInputElement>('Adınız *').required).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Təsvir *').required).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /hüquq sahibi/ }).required).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Redaksiyaya göndər →' }).disabled).toBe(true);
    expect(document.querySelector('.hp input[name="website"]')?.getAttribute('tabindex')).toBe('-1');
  });

  it('contact form asks for consent', () => {
    renderWithApp(<ContactForm />);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /razıyam/ }).required).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Göndər →' }).disabled).toBe(true);
  });
});
