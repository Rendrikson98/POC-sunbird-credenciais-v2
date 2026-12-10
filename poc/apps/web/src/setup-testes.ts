import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);

// o jsdom não implementa Blob.text(), que o navegador tem
Blob.prototype.text ??= function (this: Blob) {
  return new Promise<string>((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result as string);
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.readAsText(this);
  });
};
