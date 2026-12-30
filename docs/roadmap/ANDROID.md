# Android (uso pessoal)

**Estado:** A1 em andamento. Atualizado em 30/12/2026.

**Objetivo:** usar o editor atual no Galaxy S25 Ultra e imprimir na B1 via Bluetooth, somente para uso pessoal (sem Play Store).

**Condição de abandono:** se o BLE nativo não conseguir imprimir de forma confiável na B1 real, parar em A1.

## Decisões

- Capacitor 8: reaproveita o React/Konva atual; não existe segundo editor.
- Somente Bluetooth; sem USB.
- APK instalado diretamente no aparelho, baseado em [N2-05](../niimbot-2/specs/N2-05.md).
- Aprovado pelo usuário em 30/12/2026: começar pelo APK mínimo sem esperar N2-01 e N2-03.

Este arquivo é só um índice. Para trabalhar numa fase, leia apenas o documento dela.

| Fase | Resultado | Checkpoint | Estado | Documento |
|---|---|---|---|---|
| A1 | APK de teste imprime uma etiqueta 50×30 mm na B1 | CPA1 | Em andamento | [A1](android/A1-APK-MINIMO.md) |
| A2 | Backup JSON e PNG e imagens da galeria funcionam no Android | CPA2 | Condicional a CPA1 | [A2](android/A2-ARQUIVOS.md) |
| A3 | Conexão tolera permissão negada, Bluetooth desligado, queda e segundo plano | CPA3 | Condicional a CPA1 | [A3](android/A3-CONEXAO.md) |
| A4 | Uso confortável: voltar, teclado, rotação, barras, fontes offline e ícone | CPA4 | Condicional a CPA1 | [A4](android/A4-CONFORTO.md) |
| A5 | APK release assinado, atualizável sem perder modelos, com CI | CPA5 | Condicional a CPA2, CPA3 e CPA4 | [A5](android/A5-ENTREGA.md) |

## Regras

1. A1 primeiro; A2, A3 e A4 em qualquer ordem após o CPA1; A5 por último.
2. Nunca imprimir automaticamente.
3. Não quebrar o app desktop/web.
4. Dados do celular ficam locais; sem sincronização com o PC.
