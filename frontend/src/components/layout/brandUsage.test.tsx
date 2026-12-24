import { describe, expect, it } from 'vitest';
import { renderWithApp } from '../../test/render';
import { Footer } from './Footer';
import { Header } from './Header';
import { Topbar } from './Topbar';

describe('where the names appear', () => {
  it('«Göyçə Aşıq Mühiti» is not on the page of its own accord; the logo says «Göyçə Aşıq Məktəbi»', () => {
    renderWithApp(
      <>
        <Topbar />
        <Header />
        <Footer />
      </>,
    );
    const body = document.body.textContent;
    expect(body.split('Göyçə Aşıq Mühiti').length - 1).toBe(0);
    expect(document.querySelectorAll('.brand-t')).toHaveLength(2);
    document.querySelectorAll('.brand-t').forEach((el) => {
      expect(el.textContent).toBe('Göyçə Aşıq Məktəbi');
    });
  });
});
