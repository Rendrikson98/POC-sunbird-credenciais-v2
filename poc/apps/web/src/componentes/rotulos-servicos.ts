const rotulos: Record<string, string> = {
  banco: 'Banco da POC',
  identity: 'Sunbird Identity',
  'credential-schema': 'Sunbird Schema',
  credential: 'Sunbird Credentials',
  oid4vc: 'Sunbird OID4VC',
};

// fallback: serviço novo que a api acrescentar aparece com o nome cru
export function rotuloServico(nome: string): string {
  return rotulos[nome] ?? nome;
}
