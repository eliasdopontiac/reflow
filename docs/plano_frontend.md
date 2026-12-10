# Plano de Arquitetura & Design — Front-End Reflow (Raspberry Pi 4B + 6× ESP32)

**Versão 2 (revisada)**: monitoramento de **vibração e temperatura** de **6 ESP32 ligados por hub USB com alimentação própria** a uma **Raspberry Pi 4B (8 GB)**. Funciona **100% offline**, com duas interfaces: **dashboard web no PC (cabo Ethernet direto)** e **display local de 7" (touch/kiosk)**.

> [!IMPORTANT]
> **Escopo:** este plano cobre só o **front-end**. Os itens marcados com **🔗 Depende do back-end** são requisitos que o serviço da Pi precisa atender. Eles estão listados na [seção 7](#7-requisitos-para-o-back-end-da-pi) para alinhar com quem fizer o back-end.

---

## 1. Topologia e Fonte Única da Verdade

```mermaid
flowchart LR
    subgraph Sensores["Bancada / Equipamento"]
        E1["ESP32 #1"]
        E2["ESP32 #2"]
        E3["ESP32 #3"]
        E4["ESP32 #4"]
        E5["ESP32 #5"]
        E6["ESP32 #6"]
    end

    HUB["Hub USB (alimentação própria)"]
    E1 & E2 & E3 & E4 & E5 & E6 --> HUB

    subgraph RPi["Raspberry Pi 4B (8 GB)"]
        SER["Leitor serial (by-path / chip ID)"]
        CORE["Núcleo: alarmes + config + relógio"]
        DB[("Banco local (SQLite)")]
        API["WebSocket + REST"]
        STATIC["Servidor estático (build do front)"]
        SER --> CORE
        CORE <--> DB
        CORE <--> API
    end

    HUB -->|"Serial USB"| SER
    API <-->|"localhost"| KIOSK["Display 7 pol (/display, kiosk)"]
    API <-->|"Ethernet direto"| PC["Navegador no PC (/)"]
    STATIC --> KIOSK
    STATIC --> PC
```

**Princípios:**
- **A Pi é a fonte única da verdade.** Limites, nomes dos canais, estados de alarme, reconhecimentos e histórico ficam **no back-end**. O PC e o display são clientes iguais e veem sempre o mesmo estado. **Nada de configuração em `localStorage`**: ele guarda só preferências visuais de cada tela (tema, zoom do gráfico).
- **Zero CDN:** fontes (`.woff2`), ícones e bibliotecas vão empacotados no build.
- **O front não decide alarmes oficiais.** Quem avalia é o back-end. O front só exibe e envia os comandos (reconhecer, editar limite). O motor de alarmes em TypeScript existe só no **simulador** e nos **testes**, usando as mesmas regras.

---

## 2. Requisitos de Engenharia que Afetam o Front

### 2.1. Identificação Estável dos 6 ESP32 🔗
- O Linux pode trocar a ordem de `/dev/ttyUSB0..5` (ou `ttyACM*`) a cada boot. **O front nunca usa o nome da porta como identidade.**
- A identidade do nó é o `nodeId`, vindo do **ID gravado no firmware** (ex: MAC/chip ID do ESP32) ou da **porta física do hub** (`/dev/serial/by-path/...`).
- O `slot` (1–6) e o `label` (ex: "Zona 1") são associações configuradas no back-end. A tela **Hub USB & Sensores** mostra `nodeId`, porta física, `slot` e nome, e avisa quando aparece um ESP32 desconhecido ou fora do slot esperado.

### 2.2. Relógio e Carimbo de Tempo 🔗
- A Pi 4B **não tem RTC** e, sem internet, não sincroniza por NTP: depois de reiniciar, a hora pode estar errada.
- **Estratégia:**
  1. O back-end informa `clock.synced` (true/false) em todas as mensagens de status.
  2. Se o PC conecta e o relógio não está sincronizado, o front mostra um aviso com o botão **"Sincronizar relógio da Pi com este PC"**, que envia a hora do PC (comando `clock.set`, só pelo PC).
  3. Enquanto não houver sincronização, gráficos e CSV mostram um aviso de tempo **relativo/não confiável**.
  4. *Recomendação de hardware (fora do escopo do front):* módulo RTC (ex: DS3231) para resolver de vez.
- Os gráficos em tempo real usam o tempo do servidor (`ts`), nunca o relógio do navegador. Assim o PC e o display ficam alinhados.

### 2.3. Temperatura (faixa de operação `40–80 °C`)
Uma regra só, aplicada igual em gráficos, cards e alarmes. Os **valores padrão são editáveis pelo PC** (ver decisão pendente D1):

| Faixa | Estado | Cor |
| :--- | :--- | :--- |
| `< 40,0 °C` | Abaixo da faixa / aquecimento (informativo, **não é alarme**) | Ciano informativo (`info`) |
| `40,0 – 75,0 °C` | Operação nominal | Neutro (sem destaque) |
| `75,0 – 80,0 °C` | **Pré-alarme (HI)** | Âmbar |
| `> 80,0 °C` | **Alarme crítico (HIHI)** | Vermelho |

- **No gráfico:** banda sombreada `40–80 °C` = **faixa de operação**; linhas tracejadas em `75` (HI) e `80` (HIHI). Eixo Y padrão `20–100 °C` com auto-zoom opcional.
- **Métricas calculadas no front:** taxa de variação (`°C/min`, por média móvel), `Mín/Média/Máx` na janela visível e **dispersão entre canais** (`ΔT = máx − mín` dos 6 sensores).

### 2.4. Vibração (agnóstica: sensor ainda não definido)
- **O front exibe a grandeza que recebe, sem converter entre domínios.**
  - Conversão permitida no front: `g ↔ m/s²` (só um fator de escala).
  - **Proibido no front:** gerar `mm/s` (velocidade) a partir de aceleração. Isso exige filtragem e integração do sinal bruto e tem que ser feito no **firmware ou no back-end** 🔗. Os limites de severidade ISO 20816 só são habilitados se o dado chegar como `velocity` em `mm/s RMS`.
- **A UI se adapta ao que o sensor envia (campo `capabilities`):**
  - **Nível 1, escalar:** `rms` / `peak` → tendência + barra de severidade.
  - **Nível 2, triaxial:** `x, y, z` → comparação por eixo.
  - **Nível 3, espectral:** FFT calculada na Pi → aba de espectro. Sem FFT, o painel aparece como "Indisponível para este sensor", sem quebrar o layout.
- Os limites de vibração começam **desabilitados**, até existir uma referência de engenharia. Não inventamos valores.

### 2.5. Alarmes (modelo ISA-18.2) 🔗
- **Estados:** `Normal` → `Ativo não reconhecido` → `Ativo reconhecido` → `Normalizado não reconhecido` → `Normal`.
- **Anti-oscilação:** cada limite tem **histerese** (padrão `1,0 °C`) e **atraso de ativação** (padrão `10 s`, equivalente a 2 leituras consecutivas de 5 s). Exemplo: o HIHI ativa acima de 80,0 °C por 10 s e só normaliza abaixo de 79,0 °C.
- **Dado parado / perda de comunicação:** um nó sem pacote há mais de `3 × período esperado` (padrão **15 s** para leitura a cada 5 s) vira **`stale`** (valor esmaecido + ícone de relógio). Se a porta USB some, vira **`offline`** (alarme de comunicação). **Um valor parado nunca aparece como se fosse atual.**
- **Perda de pacotes:** o front calcula a taxa de perda pelo `seq` de cada nó e mostra na tela Hub USB.
- Todo alarme registra **início, reconhecimento (quem/qual tela), normalização e valor de pico**.

### 2.6. Conexão Front ↔ Pi
- WebSocket com **reconexão automática** (espera crescente, 0,5 s → 10 s).
- Quando a conexão cai, a tela inteira entra em **"Sem comunicação com a Pi"**: valores esmaecidos e horário da última atualização. **Nunca congelar silenciosamente o último valor.**
- Ao reconectar: busca um `snapshot` completo e preenche os gráficos com o histórico recente via REST.

---

## 3. Direção Visual (identidade Samsung + layout `Dashboard v62`, com sobriedade de instrumento)

### 3.1. Paleta Samsung

A base é a identidade oficial da Samsung: **Samsung Blue `#1428A0`** (PMS 286C), preto e branco. A linguagem visual segue o **One UI**: superfícies neutras, cards bem arredondados e o azul usado com parcimônia, só em ações e seleção.

> [!NOTE]
> Oficiais da marca são só `#1428A0`, `#000000` e `#FFFFFF`. A escala de azul, os neutros e as cores semânticas abaixo foram **derivadas** para a interface e não fazem parte do manual da Samsung.

**Escala Samsung Blue (marca e ações)**

| Token | Hex | Uso |
| :--- | :--- | :--- |
| `blue-50` | `#EEF1FB` | Fundo de item selecionado (tema claro) |
| `blue-100` | `#D6DDF5` | Hover/realce sutil no PC |
| `blue-300` | `#8FA0E6` | Bordas de foco, séries secundárias |
| `blue-500` | `#3D5BD9` | Links e ícones ativos |
| **`blue-700`** | **`#1428A0`** | **Samsung Blue: botão primário, aba ativa, logo/marca** |
| `blue-900` | `#0B1660` | Botão primário pressionado |
| `blue-dark` | `#7B93FF` | Acento primário **no tema escuro** (o `#1428A0` sobre preto tem contraste baixo demais) |

**Neutros (superfícies estilo One UI)**

| Token | Tema claro | Tema escuro | Uso |
| :--- | :--- | :--- | :--- |
| `bg` | `#F4F5F7` | `#000000` | Fundo da aplicação |
| `surface` | `#FFFFFF` | `#17171A` | Cards |
| `surface-2` | `#ECEEF2` | `#242429` | Cards aninhados, trilhas de barras |
| `border` | `#DADDE3` | `#33343A` | Divisórias e bordas |
| `text` | `#111216` | `#F2F3F5` | Texto principal e valores |
| `text-muted` | `#5B606B` | `#A0A4AD` | Rótulos, unidades, eixos |
| `text-disabled` | `#9EA3AD` | `#5F636B` | Valores `stale` / sem comunicação |

**Semântica de estado (ISA-101: cor forte só quando há desvio)**

| Token | Claro | Escuro | Significado |
| :--- | :--- | :--- | :--- |
| `ok` | `#1A7A50` | `#3CCB8A` | Comunicação OK (só no LED de status, nunca no card inteiro) |
| `info` | `#0B7FA8` | `#4CC3EC` | Abaixo da faixa / aquecimento |
| `warn` | `#A66300` | `#FFB23F` | Pré-alarme HI, `stale` |
| `alarm` | `#D0242B` | `#FF5A5F` | Alarme HIHI, `offline` |
| `alarm-bg` | `#FDECEC` | `#3A1416` | Fundo/faixa de card em alarme |
| `warn-bg` | `#FFF4E0` | `#3A2A10` | Fundo/faixa de card em pré-alarme |

> [!IMPORTANT]
> O azul Samsung **não é usado como cor de estado**. Ele indica só marca, seleção e ação. Por isso, o estado "abaixo da faixa" usa ciano (`info`), para não ser confundido com um elemento selecionado.

**Séries dos 6 canais (uso restrito ao gráfico multicanal sobreposto na aba Telemetria)**: nos **cards** (Visão Geral, Hub USB e Display 7"), não há cor diferente por canal — todos os cards nominais ficam neutros e as cores destacam **exclusivamente o estado/condição atual** (ISA-101). As 6 cores abaixo são usadas apenas quando várias linhas dividem o mesmo plano cartesiano:

| Canal | Hex (claro) | Hex (escuro) |
| :--- | :--- | :--- |
| CH1 | `#1428A0` | `#7B93FF` |
| CH2 | `#0E9FB5` | `#3FD0E6` |
| CH3 | `#7A4FD6` | `#A98BFF` |
| CH4 | `#B8378F` | `#F07AC9` |
| CH5 | `#5E6B7D` | `#B4BECC` |
| CH6 | `#2A9468` | `#5FD3A0` |

A faixa de operação `40–80 °C` nos gráficos usa `blue-50` (claro) / `#12172E` (escuro), e as linhas HI/HIHI usam `warn` / `alarm` tracejadas.

**Regras de uso**
- Contraste mínimo **WCAG AA** (4,5:1) em todo texto. O `#1428A0` sobre branco dá cerca de 11:1; as cores semânticas do tema claro foram escurecidas para passar de 4,5:1 sobre branco.
- **Display 7": tema escuro como padrão** (menos brilho e reflexo na bancada). **PC: tema claro** como padrão, com troca disponível.
- Cards com cantos de **20–24 px** (estilo One UI) e sombra mínima no tema claro; no escuro, separação só por `surface`.
- Os tokens ficam em variáveis CSS (`--color-*`) no `@theme` do Tailwind v4. Trocar de paleta no futuro é mexer num arquivo só.

### 3.2. Tipografia, formato e animação

- **O estado nunca depende só da cor:** cada estado tem também **ícone + texto** (acessibilidade e daltonismo).
- **Tipografia local:** a fonte da Samsung (*SamsungOne* / *Samsung Sharp Sans*) é proprietária. Usaremos `Inter` (interface, visual semelhante) + `JetBrains Mono` com `tabular-nums` (valores). Unidades sempre visíveis e casas decimais fixas (temperatura: 1 casa).
- **Formato pt-BR na tela:** vírgula decimal (`62,4 °C`) e datas `dd/mm/aaaa HH:mm:ss`.
- **Animações funcionais:** só o **Motion** (sem GSAP), em transições de 120–180 ms, abertura de gavetas e feedback de toque. Valores numéricos **não** animam (a leitura tem que ser instantânea).

---

## 4. Interfaces

### 4.1. Dashboard Web no PC (`/`), com acesso completo

| Módulo | Função | Elementos principais |
| :--- | :--- | :--- |
| **1. Visão Geral** | Panorama do sistema | KPIs (máx/média térmica, `ΔT` entre canais, vibração máx, `USB 6/6`, relógio sincronizado sim/não), grid dos 6 nós com sparklines, alarmes ativos. |
| **2. Telemetria** | Análise em tempo real | 1 a 6 canais sobrepostos; temperatura, vibração (RMS / eixos) e espectro quando disponível; cursor sincronizado; janela de 1 min / 10 min / 1 h. |
| **3. Hub USB & Sensores** | Diagnóstico físico | Os 6 slots com `nodeId`, porta física, status (`online/stale/offline`), taxa real (`Hz`), perda de pacotes (%), uptime, versão de firmware; associar nó ↔ slot e renomear. |
| **4. Alarmes** | Gestão ISA-18.2 | Lista de **alarmes ativos** (ordem: prioridade e tempo), botão de reconhecer (individual ou todos) e **histórico de eventos** filtrável com início, reconhecimento, fim e pico. |
| **5. Histórico & Exportação** 🔗 | Ensaios gravados | Sessões de coleta (iniciar/parar/nomear), consulta por período (dados do SQLite da Pi), replay e exportação **CSV / JSON**. |
| **6. Configurações** | Parâmetros do sistema | Limites HI/HIHI, histerese e atraso por canal; unidade de vibração; tempo de `stale`; sincronizar relógio; tema. Toda alteração fica **registrada (quem/quando)** na Pi. |

**Exportação CSV (compatível com Excel pt-BR):** separador `;`, vírgula decimal, UTF-8 com BOM, cabeçalho com unidades (`temperatura_C`, `vib_rms_g`). O arquivo traz metadados: nome da sessão, nós, limites vigentes e se o relógio estava sincronizado.

### 4.2. Display 7" (`/display`): kiosk só de operação

**Permissões:** o display **visualiza e reconhece alarmes**. **Não edita** limites, nomes nem relógio (isso evita teclado virtual e mudanças acidentais). Configuração só pelo PC.

**Resolução:** layout fluido validado em **`800×480`**, **`1024×600`** e **`1280×720`** (Touch Display 2 oficial girado). Ver decisão pendente D2.

1. **Barra superior (≈44 px):** status geral, `USB 6/6`, conexão com a Pi, aviso de relógio não sincronizado e horário.
2. **Grid Principal `3×2` (3 Regiões × Motor TOP / BOT):** 3 colunas correspondendo às **Regiões 01, 02 e 03** (com cabeçalho de coluna mostrando `ΔT TOP–BOT`), **linha superior = Motor TOP** e **linha inferior = Motor BOT**, sem rolagem. Cada card exibe status (ícone + texto), **temperatura em destaque**, vibração RMS e **Bullet Chart ISA-101** (faixa `40–80 °C` + pico de 5 min), com cores guiadas **apenas pela condição atual**. Em alarme, o card ganha **borda e faixa** de cor (pisca só enquanto **não reconhecido**).
3. **Gaveta de detalhe (ao tocar num card):** gráfico `uPlot` dos últimos **10 min (leituras de 5 s com pontos visíveis)**, `Mín/Máx`, eixos se disponíveis, botões ≥ 48 px (`R1 TOP` … `R3 BOT`, Reconhecer, Voltar).
4. **Faixa de alarme:** quando há alarme não reconhecido, aparece uma barra fixa no rodapé com contagem e botão "Ver".
5. **Regras de toque:** sem hover, sem campos de texto, sem gestos complexos. Feedback visual em todo toque.

> [!TIP]
> **Preview do display no PC:** rota `/display-preview` mostra `/display` dentro de molduras de `800×480`, `1024×600` e `1280×720`, para validar o layout sem a Pi.

---

## 5. Stack e Performance

- **Base:** `React 19` + `TypeScript` + `Vite` + `Tailwind CSS v4`.
  - O Tailwind v4 exige **Chromium ≥ 111**. O Raspberry Pi OS Bookworm atende; confirmar também o navegador do PC.
- **Componentes (copiados para `src/components/ui`, 100% offline):**
  - **`shadcn/ui` + `Animate UI`:** sidebar, tabs, drawer, dialog, switch, toast.
  - **`Vengeance UI` / `Forge UI`:** só como **referência de layout** (bento grid dos cards, botões com feedback de toque). **Sem efeito vidro (`backdrop-filter`), shaders ou partículas**, que pesam na GPU da Pi.
  - **Estilo `Uiverse`:** LEDs de status e badges em CSS puro.
  - `UI Lora`: descartada (foco em React Native).
- **Gráficos:** `uPlot` (Canvas) nas séries temporais; SVG próprio para medidores e barras.
  - Atualização visual limitada a **~10 FPS no kiosk** e **~30 FPS no PC**. Os dados chegam em lote e o redesenho acontece em `requestAnimationFrame`.
- **Estado:** `Zustand` para o estado da UI + **ring buffer em `Float64Array`** por canal (tamanho fixo e memória estável). As séries de alta frequência **ficam fora do estado reativo do React**, para evitar re-render a cada amostra.
- **Validação de mensagens:** schemas `zod` iguais aos tipos TypeScript. Uma mensagem inválida é descartada e contada como erro na tela de diagnóstico.
- **Camada de dados (*Adapter Pattern*):**
  - `MockTelemetryProvider`: simula os 6 ESP32 (curvas térmicas 40–80 °C, ruído, vibração escalar/triaxial, perda de pacotes, `stale`, desconexão USB, relógio não sincronizado). Tem um **painel de controle de testes** para injetar falhas.
  - `WebSocketTelemetryProvider`: conexão real, com o **mesmo contrato**.
- **Kiosk na Pi:** Chromium com `--kiosk`, cursor oculto, protetor de tela/blanking desativado. Recarga automática da página se o front perder a conexão por muito tempo (watchdog).

---

## 6. Contrato de Dados (v1, proposta)

Todas as mensagens WebSocket seguem o mesmo envelope:

```json
{ "v": 1, "type": "<tipo>", "ts": 1765311000125, "data": { } }
```

| `type` | Direção | Frequência | Conteúdo |
| :--- | :--- | :--- | :--- |
| `snapshot` | Pi → front | Ao conectar | Estado completo: nós, config, alarmes ativos, relógio. |
| `telemetry` | Pi → front | **2–10 Hz** (resumo) | Valores atuais de todos os nós. |
| `waveform` | Pi → front | Sob demanda | Forma de onda / FFT de **um** nó, só enquanto a tela estiver aberta (`subscribe` / `unsubscribe`). |
| `alarm` | Pi → front | Por evento | Mudança de estado de um alarme. |
| `node` | Pi → front | Por evento | Nó conectou/desconectou/mudou de slot. |
| `config` | Pi → front | Por evento | Configuração alterada (por qualquer cliente). |
| `cmd` | front → Pi | Por ação | `alarm.ack`, `config.set`, `clock.set`, `session.start/stop`, `subscribe`. Cada comando recebe uma resposta `ack`/`error` com `requestId`. |

**Exemplo de `telemetry`:**

```json
{
  "v": 1,
  "type": "telemetry",
  "ts": 1765311000125,
  "data": {
    "clock": { "synced": true },
    "hub": { "connected": 6, "expected": 6 },
    "nodes": [
      {
        "nodeId": "esp32-a1b2c3d4e5f6",
        "slot": 1,
        "status": "online",
        "seq": 48213,
        "lastSeenTs": 1765311000098,
        "fw": "1.0.3",
        "temperature": { "value": 62.4, "unit": "C", "quality": "good" },
        "vibration": {
          "capabilities": ["scalar", "triaxial"],
          "quantity": "acceleration",
          "unit": "g",
          "rms": 1.85,
          "peak": 2.94,
          "axes": { "x": 0.92, "y": 1.41, "z": 0.76 }
        }
      }
    ]
  }
}
```

- `status`: `online | stale | offline | unknown`
- `quality`: `good | uncertain | bad` (ex: sensor desconectado no ESP32 ou leitura fora do range físico)
- `quantity`: `acceleration | velocity`; `unit`: `g | m/s2 | mm/s`
- Campos ausentes = recurso indisponível (a UI se adapta). `null` = valor momentaneamente inválido.
- O `label` e os limites vêm no `snapshot`/`config`, não em cada pacote de telemetria.
- O contrato será publicado como **JSON Schema** em `docs/contract/` e servirá de referência para o back-end.

**REST (consultas pesadas):** `GET /api/history?nodes=&from=&to=&step=`, `GET /api/alarms/events`, `GET /api/sessions`, `GET /api/export/{sessionId}.csv`.

---

## 7. Requisitos para o Back-End da Pi

O front-end assume que o back-end vai:
1. Identificar os ESP32 por **chip ID ou `by-path`** e manter a associação nó ↔ slot ↔ nome.
2. **Persistir** config, alarmes, eventos e séries (SQLite), com descarte automático dos dados mais antigos (retenção configurável).
3. **Avaliar os alarmes** (histerese, atraso, `stale`) e transmitir as mudanças de estado.
4. Informar `clock.synced` e aceitar `clock.set`.
5. Calcular `mm/s` RMS e FFT, se esses recursos forem desejados.
6. Servir o build estático e o WebSocket/REST na mesma origem (sem CORS).
7. Distinguir cliente **PC** de **kiosk** (ex: por origem `localhost` vs. rede) para aplicar as permissões.

---

## 8. Testes e Qualidade

- **Vitest:** ring buffer, regras de faixa e histerese (simulador), cálculo de `°C/min`, perda por `seq`, formatação pt-BR, geração de CSV, validação `zod` do contrato.
- **Playwright:** capturas de tela de `/display` em `800×480`, `1024×600` e `1280×720` (sem rolagem, sem cortes); fluxo de alarme (dispara → reconhece → normaliza); perda e retorno da conexão.
- **Teste de resistência:** simulador rodando 24 h no Chromium da Pi, com acompanhamento de memória e FPS.

---

## 9. Roadmap (reordenado)

1. **Fase 1: Fundação e contrato**
   - Setup Vite + React + TS + Tailwind offline; tokens visuais, fontes locais e formatação pt-BR.
   - **Contrato v1** (tipos + `zod` + JSON Schema), ring buffer, store e **regras de alarme/estado** compartilhadas.
   - `MockTelemetryProvider` + painel de injeção de falhas. Testes Vitest da base.
2. **Fase 2: Display 7" (`/display`)**
   - Grid `3×2`, estados `online/stale/offline`, faixa e reconhecimento de alarmes, gaveta de detalhe, preview nas 3 resoluções + Playwright.
   - *(Vem antes do PC porque é a interface crítica de operação e valida todo o modelo de estado.)*
3. **Fase 3: Dashboard PC: Visão Geral, Hub USB e Alarmes**
   - Layout com sidebar, Visão Geral, diagnóstico do hub (slots, perda, firmware) e gestão de alarmes ISA-18.2.
4. **Fase 4: Telemetria e gráficos avançados**
   - `uPlot` multicanal, cursor sincronizado, janelas temporais, vibração adaptativa (escalar/triaxial/espectral via `waveform`).
5. **Fase 5: Configurações, histórico, exportação e integração real**
   - Configurações com registro de alterações, sincronização de relógio, sessões, histórico REST, CSV pt-BR; `WebSocketTelemetryProvider` testado com o back-end real e teste de resistência de 24 h na Pi.

---

## 10. Decisões Pendentes

| # | Decisão | Padrão adotado até confirmar |
| :--- | :--- | :--- |
| **D1** | Os **80 °C** são o limite de alarme (HIHI) ou só o fim da faixa normal? | HI = 75 °C, HIHI = 80 °C (editável) |
| **D2** | Modelo/resolução do display de 7" | Layout validado em 800×480, 1024×600 e 1280×720 |
| **D3** | Sensor de vibração, grandeza (`g` / `mm/s`) e se haverá FFT | Escalar + triaxial em `g`, limites desabilitados |
| **D4** | Taxa de amostragem e de envio dos ESP32 | Resumo a cada **5 s (0,2 Hz)** por nó (`stale` = 15 s) |
| **D5** | Retenção do histórico na Pi (dias/semanas) | 30 dias |
| **D6** | Haverá RTC na Pi ou só sincronização pelo PC? | Sincronização pelo PC + aviso na UI |
