// Linha de comando da carteira de teste; a lógica está em src/adaptadores/carteira-teste/.
import { apresentar, exportarCredencial, resgatarOferta } from '../src/adaptadores/carteira-teste/carteira-teste.js';

const [modo, arg, arquivo] = process.argv.slice(2);

const tarefa =
  modo === 'exportar'
    ? exportarCredencial(arg).then((d) => console.log('Credencial gravada em', d))
    : modo === 'apresentar' && arg
      ? apresentar(arg, { arquivo }).then((r) => console.log('Apresentação enviada.', JSON.stringify(r)))
      : modo === 'resgatar' && arg
        ? resgatarOferta(arg).then((c) => {
            const sujeito = c.credentialSubject as { nomeCompleto?: string; validoAte?: string } | undefined;
            console.log('Tipo:', (c.type as string[]).join(', '));
            console.log('Nome:', sujeito?.nomeCompleto);
            console.log('Válida até:', sujeito?.validoAte ?? 'sem validade');
          })
        : null;
if (!tarefa) {
  console.error('Uso: npm run resgatar -w @poc/api -- "<link da oferta>"');
  console.error('     npm run exportar -w @poc/api -- [arquivo da carteira]');
  console.error('     npm run apresentar -w @poc/api -- "<openid4vp://...>" [arquivo da carteira]');
  process.exit(2);
}
tarefa.catch((e: Error) => {
  console.error(`Falha (${modo}):`, e.message);
  process.exit(1);
});
