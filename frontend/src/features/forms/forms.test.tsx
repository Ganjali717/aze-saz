import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithApp } from '../../test/render';
import { ContactForm } from './ContactForm';
import { SubmitMaterialForm } from './SubmitMaterialForm';

describe('public forms', () => {
  it('material: required fields, a look before sending, back without losses, no send before Turnstile', async () => {
    renderWithApp(<SubmitMaterialForm />);
    expect(screen.getByLabelText<HTMLInputElement>('Adınız *').required).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Qısa təsvir *').required).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /hüquq sahibi/ }).required).toBe(true);
    expect(document.querySelector('.hp input[name="website"]')?.getAttribute('tabindex')).toBe('-1');

    await userEvent.click(screen.getByRole('radio', { name: 'Foto' }));
    await userEvent.type(screen.getByLabelText('Qısa təsvir *'), 'Toy, 1968');
    await userEvent.type(screen.getByLabelText('YouTube və ya başqa keçid'), 'https://youtu.be/x');
    await userEvent.type(screen.getByLabelText('Adınız *'), 'Elçin');
    await userEvent.type(screen.getByLabelText('E-poçt *'), 'e@example.az');
    await userEvent.click(screen.getByRole('checkbox', { name: /hüquq sahibi/ }));
    await userEvent.click(screen.getByRole('button', { name: /Davam et/ }));

    expect(screen.getByRole('heading', { name: '2. Yoxlayın və göndərin' })).toBeTruthy();
    expect(screen.getByText('Foto', { selector: 'dd' })).toBeTruthy();
    expect(screen.getByText(/Toy, 1968/, { selector: 'dd' }).textContent).toContain('https://youtu.be/x');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Redaksiyaya göndər →' }).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Geri' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Qısa təsvir *').value).toBe('Toy, 1968');
  });

  it('contact form asks for consent', () => {
    renderWithApp(<ContactForm />);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /razıyam/ }).required).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Göndər →' }).disabled).toBe(true);
  });
});
