import { describe, expect, it } from 'vitest';

import { containsPersonalData, redact, redactText } from '../../src/ai/redact';

describe('redact', () => {
  it.each([
    ['Meu CPF é 123.456.789-09.', 'Meu CPF é [CPF].'],
    ['CPF 12345678909 no cadastro', 'CPF [CPF] no cadastro'],
    ['CNPJ 11.222.333/0001-81', 'CNPJ [CNPJ]'],
    ['CNPJ 11222333000181', 'CNPJ [CNPJ]'],
    ['Escreva para joao.silva@example.com.br hoje', 'Escreva para [EMAIL] hoje'],
    ['Ligue +55 (11) 98765-4321', 'Ligue [TELEFONE]'],
    ['Fixo (11) 3333-4444', 'Fixo [TELEFONE]'],
    ['Celular 11 987654321', 'Celular [TELEFONE]'],
    ['Recado 98765-4321', 'Recado [TELEFONE]'],
    ['Cartão 4111 1111 1111 1111', 'Cartão [NUMERO]'],
    ['Cartão 4111.1111.1111.1111', 'Cartão [NUMERO]'],
    ['Conta 1234567890123', 'Conta [NUMERO]'],
    ['Cartão 4111-1111-1111-1111-123', 'Cartão [NUMERO]'],
    ['Código K7QM-4TXP-92HD', 'Código [CODIGO]'],
  ])('replaces personal data in %j', (input, expected) => {
    expect(redactText(input)).toBe(expected);
    expect(containsPersonalData(input)).toBe(true);
  });

  it('keeps values, dates and short numbers a report needs', () => {
    const text = 'Paguei R$ 1.234,56 em 12/08/2026, pedido 12345, protocolo 2026.';
    expect(redact(text)).toStrictEqual({ text, redacted: false });
  });

  it('replaces every occurrence and says so', () => {
    expect(redact('a@b.com e c@d.org, CPF 111.444.777-35 e 529.982.247-25')).toStrictEqual({
      text: '[EMAIL] e [EMAIL], CPF [CPF] e [CPF]',
      redacted: true,
    });
  });

  it('redacts known participant full names and tokens without touching connectors', () => {
    const input =
      'A atendente Maria das Dores e Souza ligou para Maria; João dos Santos respondeu.';
    expect(redact(input, ['Maria das Dores', 'João dos Santos'])).toStrictEqual({
      text: 'A atendente [NOME] e Souza ligou para [NOME]; [NOME] respondeu.',
      redacted: true,
    });
    expect(redactText('Contato com ana@example.com para Ana', ['Ana'])).toBe(
      'Contato com [EMAIL] para [NOME]',
    );
  });
});
