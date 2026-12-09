# Reflow — Front-End de Monitoramento Térmico & Vibração

Interface web **100% offline** para monitoramento de **6× ESP32 conectados via Hub USB alimentado** a uma **Raspberry Pi 4B (8 GB)**, com duas interfaces integradas:

- **Dashboard Web PC (`/`):** acesso pelo navegador via cabo Ethernet direto (`192.168.50.1`).
- **Display Local 7" Kiosk (`/display`):** layout Zero-Scroll `3×2` para toque (`800×480`, `1024×600` e `1280×720`), visualização e reconhecimento de alarmes.
- **Simulador do Display 7" no PC (`/display-preview`):** pré-visualização nas 3 resoluções com injeção rápida de falhas.

## Documentação

- [Plano do Front-End](./docs/plano_frontend.md)
- [Plano de Conexões (Pi ↔ 6× ESP32)](./docs/plano_conexoes.md)
- [JSON Schema do Contrato v1](./docs/contract/telemetry-v1.schema.json)

## Comandos

```bash
# Instalar dependências
npm install

# Rodar em desenvolvimento (com simulador 6x ESP32 ativo)
npm run dev

# Executar testes unitários (RingBuffer, Alarmes ISA-18.2, Zod, CSV pt-BR)
npm test

# Gerar build estático 100% offline para servir na Raspberry Pi (pasta dist/)
npm run build
```

## Principais Recursos Implementados

- **Paleta Samsung (Samsung Blue `#1428A0` + One UI)** com semântica **ISA-101** (cor forte apenas em desvios, tema escuro padrão no Display 7" e claro no PC).
- **Contrato de Dados v1 (`Zod` + JSON Schema):** suporte a `snapshot`, `telemetry` (5 Hz), `waveform` / FFT sob demanda, `alarm`, `config` e comandos `cmd`.
- **Alarmes ISA-18.2:** estados `active_unacked`, `active_acked`, `cleared_unacked` e `normal`, com histerese (`1,0 °C`), atraso anti-oscilação (`3 s`), detecção de `stale` (dado parado) e `offline`.
- **Motor Gráfico `uPlot` (HTML5 Canvas):** faixa nominal `40–80 °C` sombreada, linhas `HI`/`HIHI`, `Float64Array` RingBuffer fora do estado React.
- **Exportação CSV Excel pt-BR:** UTF-8 com BOM, separador `;`, vírgula decimal e cabeçalho de metadados (incluindo aviso se o relógio da Pi não estiver sincronizado).
