# Plano de Conexões — Raspberry Pi 4B ↔ 6× ESP32 (Hub USB)

Este plano cobre o caminho dos dados **do sensor até o serviço da Pi**: hardware, alimentação, configuração do Linux, protocolo serial e testes de bancada. Ele complementa o [plano do front-end](./plano_frontend.md) (seções 2 e 7).

```mermaid
flowchart LR
    subgraph NO["Cada nó (x6)"]
        T["Sensor de temperatura"] --> ESP["ESP32"]
        A["Acelerômetro"] --> ESP
    end
    ESP -->|"USB (dados + 5 V)"| HUB["Hub USB 2.0 alimentado (7 portas)"]
    PSU1["Fonte do hub 5 V / 4 A"] --> HUB
    HUB -->|"1 cabo USB"| PI["Raspberry Pi 4B"]
    PSU2["Fonte oficial Pi 5,1 V / 3 A"] --> PI
    PI --> SVC["Serviço leitor serial"]
    SVC --> CORE["Núcleo (alarmes, SQLite, WebSocket)"]
```

---

## 1. Hardware e Alimentação

### 1.1. Lista de materiais (sugestão)

| Item | Qtd | Observação |
| :--- | :--- | :--- |
| Raspberry Pi 4B 8 GB | 1 | Fonte **oficial 5,1 V / 3 A** própria |
| Hub USB 2.0 **alimentado**, 7 portas, com chave por porta | 1 | Preferir um hub com **MTT** (Multi-TT) e fonte ≥ **5 V / 4 A** |
| ESP32 DevKit (CP2102) **ou** ESP32-S3 (USB nativo) | 6 | **Mesmo modelo nos 6** (ver decisão C1) |
| Cabos USB curtos (≤ 1,5 m), com blindagem e ferrite | 6 + 1 | Comprimento máximo do USB 2.0: 5 m. Na prática, ≤ 3 m em ambiente com ruído |
| Sensor de temperatura | 6 | Ver seção 2 |
| Acelerômetro | 6 | Ver seção 2 |
| Abraçadeiras / prensa-cabos / suporte do hub | — | **Alívio de tensão é obrigatório** (vibração solta conectores) |
| Etiquetas | — | Numerar cada porta do hub e cada ESP32 (`S1..S6`) |

### 1.2. Orçamento de energia

| Consumo por ESP32 | Wi-Fi/BT ligados | **Wi-Fi/BT desligados (recomendado)** |
| :--- | :--- | :--- |
| ESP32 + sensores | 150–250 mA (picos de ~500 mA) | **≈ 60–90 mA** |
| 6 nós | até ~1,5 A (picos de 3 A) | **≈ 0,5 A** |

- **O firmware desliga Wi-Fi e Bluetooth** (`esp_wifi_stop`, `esp_bt_controller_disable`). Além de reduzir o consumo, isso diminui o ruído elétrico e o calor.
- Uma fonte de 4 A no hub dá folga mesmo com Wi-Fi ligado durante testes.

> [!WARNING]
> **Backfeed:** muitos hubs alimentados devolvem 5 V pela porta de upstream para a Pi. Isso pode impedir que a Pi desligue/reinicie de forma limpa ou causar instabilidade. Escolher um hub **sem backfeed**, ou usar um cabo/adaptador que **corte o pino VBUS** no cabo hub → Pi (só dados + GND). A Pi é sempre alimentada **só** pela fonte dela.

### 1.3. Aterramento e ruído

- Todos os ESP32 compartilham o **GND** via USB com a Pi. Se os sensores ficarem montados em **máquinas com terras diferentes** (motores, inversores), pode haver laço de terra, com ruído nas leituras ou até queima de portas.
- **Mitigação, por ordem de custo:**
  1. Sensores com corpo isolado da carcaça da máquina (fixação com isolador).
  2. Cabos blindados, ferrite nas duas pontas, cabos de sensor longe de cabos de potência.
  3. **Isolador USB** (ex: baseado em ADuM3160/ADuM4160) em cada nó exposto a máquinas com inversor de frequência.
- Ver decisão C4: onde exatamente os sensores serão montados.

### 1.4. Montagem mecânica

- O hub e a Pi ficam **fora da estrutura que vibra**, em caixa fixa.
- Cada ESP32 fica numa caixa própria, com o cabo USB preso por **prensa-cabo / abraçadeira**, e conector **colado ou travado** (micro-USB solta com vibração; USB-C é mais firme).
- Cada porta do hub é **sempre a mesma para o mesmo slot**, marcada com etiqueta. A identificação no Linux depende disso (seção 3).

---

## 2. Sensores e Ligação no ESP32 (proposta, ver decisões C2/C3)

### 2.1. Temperatura (faixa 40–80 °C)

| Opção | Precisão típica | Interface | Comentário |
| :--- | :--- | :--- | :--- |
| **DS18B20** (encapsulado inox) | ±0,5 °C | 1-Wire | Simples e barato. **Padrão sugerido para começar.** |
| **PT100/PT1000 + MAX31865** | ±0,1–0,3 °C (classe A/B) | SPI | Melhor para relatório de engenharia e calibração |
| NTC 10k + ADC | ±1 °C (o ADC do ESP32 não é linear) | Analógica | Não recomendado |

### 2.2. Vibração

| Opção | Faixa / banda | Interface | Comentário |
| :--- | :--- | :--- | :--- |
| **ADXL345** | ±16 g, até 3,2 kHz | SPI/I²C | Bom custo-benefício. **Padrão sugerido.** |
| ADXL355 / ISM330DHCX | Baixo ruído | SPI | Melhor para análise espectral |
| MPU6050 | ±16 g, ~1 kHz, ruído maior | I²C | Só para protótipo |

### 2.3. Pinagem sugerida (ESP32 DevKit, padrão nos 6 nós)

| Sinal | GPIO | Observação |
| :--- | :--- | :--- |
| DS18B20 DATA | GPIO 4 | Resistor de pull-up 4,7 kΩ para 3,3 V |
| ADXL345 SCK | GPIO 18 | **SPI** (mais rápido e imune que I²C em cabo) |
| ADXL345 MISO (SDO) | GPIO 19 | |
| ADXL345 MOSI (SDA) | GPIO 23 | |
| ADXL345 CS | GPIO 5 | |
| ADXL345 INT1 | GPIO 27 | Interrupção de "dado pronto" (amostragem precisa) |
| LED de status | GPIO 2 | Pisca: ativo / aceso: erro de sensor |

- Os sensores são alimentados em **3,3 V** pelo regulador do ESP32. Os cabos sensor ↔ ESP32 devem ter **≤ 30 cm** (SPI) ou ser blindados.
- **Não usar** GPIOs de boot (0, 2 com cuidado, 12, 15) para sinais externos com pull-up/down.

---

## 3. Configuração do Linux (Raspberry Pi OS Bookworm 64-bit)

### 3.1. Nome fixo por porta física (udev)

O Linux numera `/dev/ttyUSB*` / `/dev/ttyACM*` na ordem em que os dispositivos aparecem, e essa ordem muda. Criamos nomes fixos **pela porta física do hub**:

```bash
# Descobrir o caminho físico de cada ESP32 conectado
udevadm info -q property -n /dev/ttyUSB0 | grep ID_PATH
```

`/etc/udev/rules.d/99-reflow.rules` (o valor de `ID_PATH` vem do comando acima):

```udev
SUBSYSTEM=="tty", ENV{ID_PATH}=="platform-fd500000.pcie-pci-0000:01:00.0-usb-0:1.1.1:1.0", SYMLINK+="reflow/slot1"
SUBSYSTEM=="tty", ENV{ID_PATH}=="platform-fd500000.pcie-pci-0000:01:00.0-usb-0:1.1.2:1.0", SYMLINK+="reflow/slot2"
# ... slot3 a slot6
```

- Resultado: `/dev/reflow/slot1` … `/dev/reflow/slot6`, ligados à **porta física**, independentemente da ordem de boot.
- **Dupla verificação:** ao conectar, o serviço lê o **chip ID** (MAC eFuse) enviado pelo ESP32 na mensagem `HELLO`. Se o chip ID não for o cadastrado naquele slot, gera o aviso "nó trocado de porta" (o front mostra isso na tela Hub USB).
- **Importante:** o hub tem que ficar **sempre na mesma porta USB da Pi** (sugestão: porta USB 2.0 preta, superior). Trocar de porta muda o `ID_PATH`.

### 3.2. Ajustes de sistema

| Ajuste | Comando / arquivo | Motivo |
| :--- | :--- | :--- |
| Permissão serial | `sudo usermod -aG dialout reflow` | Serviço roda sem root |
| Remover `brltty` | `sudo apt purge brltty` | Ele "sequestra" portas CH340/CP210x |
| Desativar ModemManager | `sudo systemctl disable --now ModemManager` | Envia comandos AT para as portas seriais |
| Desligar autosuspend USB | `usbcore.autosuspend=-1` em `/boot/firmware/cmdline.txt` | Evita que o hub ou ESP32 "durmam" |
| Desligar Wi-Fi/BT da Pi (opcional) | `dtoverlay=disable-wifi`, `disable-bt` em `config.txt` | Menos ruído/consumo, a rede é cabeada |
| Rede direta com o PC | IP fixo `192.168.50.1/24` na Pi, `192.168.50.2/24` no PC | Cabo direto, sem DHCP |
| Log persistente | `Storage=persistent` em `journald.conf` | Diagnosticar desconexões depois de reiniciar |

### 3.3. Reset automático ao abrir a porta (DTR/RTS)

Nos ESP32 com conversor USB-serial (CP2102/CH340), **abrir a porta serial reinicia o ESP32** (circuito de auto-reset via DTR/RTS).
- O serviço abre a porta com **DTR e RTS desativados** (`dsrdtr=False, rtscts=False`, e força `dtr=False`/`rts=False` logo após abrir).
- Mesmo assim, o protocolo **trata reinício do ESP32 como normal**: o nó envia um `HELLO` novo, o `seq` volta a zero e o serviço registra o evento "nó reiniciado".
- No ESP32-S3 com USB nativo (CDC), não existe esse reset, mas a porta some e volta quando o ESP32 reinicia. O serviço precisa reabrir a porta sozinho.

---

## 4. Protocolo Serial ESP32 → Pi (v1)

### 4.1. Escolhas

| Item | Decisão | Motivo |
| :--- | :--- | :--- |
| Velocidade | **921 600 baud** (CP2102/CH340). Com USB nativo, o baud é ignorado. | Folga para forma de onda sob demanda |
| Formato | **Binário**, little-endian | Compacto e sem parsing de texto |
| Enquadramento | **COBS** + delimitador `0x00` | Ressincroniza sozinho após byte perdido |
| Integridade | **CRC-16/CCITT-FALSE** no fim de cada frame | Detecta corrupção (ruído) |
| Versionamento | 1º byte do frame = versão do protocolo | Evolução sem quebrar |
| Depuração | Comando `DEBUG_TEXT` liga uma saída legível em texto | Facilita bancada sem ferramenta |

> [!NOTE]
> **Por que não JSON pela serial?** Ele funciona no início, mas é ~5× maior, não tem verificação de integridade e não ressincroniza com segurança depois de um byte corrompido. O JSON fica só entre a Pi e o front (WebSocket).

### 4.2. Estrutura do frame (antes do COBS)

| Campo | Tipo | Descrição |
| :--- | :--- | :--- |
| `ver` | u8 | Versão do protocolo (`1`) |
| `type` | u8 | Tipo da mensagem |
| `seq` | u32 | Contador por nó (detecta perda; volta a 0 ao reiniciar) |
| `t_ms` | u32 | Tempo desde o boot do ESP32 (ms) |
| `len` | u16 | Tamanho do payload |
| `payload` | bytes | Conteúdo do tipo |
| `crc` | u16 | CRC-16 de `ver` até o fim do `payload` |

### 4.3. Mensagens ESP32 → Pi

| `type` | Nome | Quando | Payload principal |
| :--- | :--- | :--- | :--- |
| `0x01` | `HELLO` | No boot e quando a Pi pede `GET_INFO` | `chip_id` (6 B), versão do firmware, modelo dos sensores, `capabilities` (bits: temp, vib escalar, triaxial, FFT, velocidade), taxas configuradas |
| `0x02` | `HEARTBEAT` | 1 Hz | Estado, temperatura interna do ESP32, contadores de erro |
| `0x10` | `DATA` | **A cada 5 s (0,2 Hz)** (configurável) | Ver 4.4 |
| `0x11` | `WAVE` | Só quando a Pi assina | Bloco da forma de onda bruta (ex: 256 amostras × 3 eixos, int16) |
| `0x12` | `SPECTRUM` | Só quando a Pi assina (se houver FFT no ESP32) | Bins de magnitude + resolução em Hz |
| `0x20` | `ACK` / `NACK` | Resposta a comando | `req_id`, código de erro |
| `0x30` | `FAULT` | Em evento | Código (sensor ausente, leitura inválida, overrun de buffer) |

### 4.4. Payload `DATA` (resumo, 24 bytes)

| Campo | Tipo | Unidade / escala |
| :--- | :--- | :--- |
| `temp` | i16 | °C × 100 (ex: `6240` = 62,40 °C) |
| `temp_q` | u8 | Qualidade: 0 = boa, 1 = incerta, 2 = ruim/sensor ausente |
| `vib_flags` | u8 | Bits: grandeza (aceleração/velocidade), eixos válidos, saturação |
| `rms_x`, `rms_y`, `rms_z` | u16 ×3 | mg (aceleração) ou µm/s (velocidade) |
| `rms_total` | u16 | Mesma unidade (vetorial) |
| `peak` | u16 | Mesma unidade (pico na janela) |
| `win_ms` | u16 | Janela usada no cálculo do RMS |
| `n_samples` | u16 | Amostras na janela (verifica a taxa real) |
| `reserved` | u16 | Uso futuro |

- **O ESP32 calcula RMS/pico em janelas de 5 s** a partir da amostragem interna do acelerômetro (padrão **1600 Hz**, via interrupção `INT1`) e envia **1 resumo a cada 5 s**. A forma de onda bruta só sai quando alguém está olhando aquele canal.
- Se o projeto exigir **mm/s RMS (ISO 20816)**, o ESP32 ou a Pi aplicam filtro passa-banda 10–1000 Hz + integração. Decisão C3.

### 4.5. Comandos Pi → ESP32

| `type` | Comando | Função |
| :--- | :--- | :--- |
| `0x80` | `PING` | Teste de vida (responde `ACK`) |
| `0x81` | `GET_INFO` | Pede `HELLO` |
| `0x82` | `SET_RATE` | Taxa de `DATA` (1–10 Hz) e de amostragem do acelerômetro |
| `0x83` | `SUBSCRIBE_WAVE` | Liga/desliga `WAVE`/`SPECTRUM` (com tempo de expiração, ex: 30 s, renovado pela Pi) |
| `0x84` | `DEBUG_TEXT` | Liga/desliga saída de texto para bancada |
| `0x85` | `REBOOT` | Reinicia o nó |
| `0x86` | `IDENTIFY` | Pisca o LED do nó por 10 s (achar fisicamente "qual é o slot 3") |

- Cada comando leva um `req_id`. Sem `ACK` em 500 ms → até 3 tentativas → falha registrada.
- `SUBSCRIBE_WAVE` **expira sozinho**: se a Pi travar ou o usuário fechar a tela, o ESP32 volta a mandar só resumo.

### 4.6. Banda necessária

| Cenário | Por nó | 6 nós | Capacidade |
| :--- | :--- | :--- | :--- |
| Só `DATA` a 5 Hz + `HEARTBEAT` | ~0,3 kB/s | ~2 kB/s | 921 600 baud ≈ 92 kB/s por nó |
| `WAVE` 1600 Hz × 3 eixos × int16 | ~10 kB/s | — (1 canal por vez na UI) | OK |
| Pior caso: `WAVE` nos 6 ao mesmo tempo | ~10 kB/s | ~60 kB/s | Hub USB 2.0 (full-speed por TT ≈ 1 MB/s útil): OK |

### 4.7. Tempo e sincronismo

- O ESP32 **não precisa de relógio de parede**: envia só `t_ms` (desde o boot).
- O serviço da Pi carimba cada frame com o horário de recepção e **estima o deslocamento** `pi_time − t_ms` por nó (filtrando o jitter do USB). Assim, as amostras de um mesmo nó ficam com intervalo exato, e os 6 nós ficam alinhados com erro de poucos ms.
- A hora "real" vem do relógio da Pi (sincronizado pelo PC ou por RTC, ver plano do front, seção 2.2).

---

## 5. Serviço Leitor na Pi

```mermaid
stateDiagram-v2
    [*] --> Aguardando
    Aguardando --> Abrindo: porta /dev/reflow/slotN apareceu (udev)
    Abrindo --> Handshake: porta aberta (DTR/RTS off)
    Handshake --> Ativo: HELLO válido e chip ID confere
    Handshake --> Conflito: chip ID diferente do cadastrado
    Conflito --> Ativo: operador confirma no PC
    Ativo --> Stale: sem DATA há mais de 3 s
    Stale --> Ativo: DATA voltou
    Stale --> Aguardando: porta sumiu
    Ativo --> Aguardando: porta sumiu / erro de I/O
    Handshake --> Aguardando: sem HELLO em 3 s (tenta GET_INFO 3x)
```

- **Uma tarefa assíncrona por slot.** Uma porta com problema nunca trava as outras.
- **Detecção de conexão por eventos do udev** (`pyudev` / `udev` monitor), com reabertura automática (espera 0,5 s → 5 s).
- **Métricas por nó** (enviadas ao front na tela Hub USB): frames/s, perda (`seq`), erros de CRC, reinícios, uptime, última leitura.
- **Watchdog systemd** (`WatchdogSec=10`): se o serviço travar, o systemd o reinicia.
- **Tecnologia sugerida:** Python 3.11 + `pyserial-asyncio` + `FastAPI` (WebSocket/REST) + SQLite. Alternativa: Node.js + `serialport`. Ver decisão C5.
- **Simulador de ESP32:** script que cria portas virtuais (`socat` / pty) e emite o mesmo protocolo. Permite testar o serviço e o front sem hardware.

---

## 6. Testes de Bancada

| # | Teste | Critério de aprovação |
| :--- | :--- | :--- |
| T1 | Ligar os 6 nós, reiniciar a Pi 10× | Cada slot mantém o mesmo `chip_id` em 10/10 |
| T2 | Desconectar e reconectar cada cabo USB | Volta a `Ativo` em < 3 s; front mostra `offline` → `online` |
| T3 | Desligar e religar a fonte do hub | Os 6 nós voltam sozinhos em < 10 s |
| T4 | Trocar dois ESP32 de porta | Alerta "nó trocado de porta" |
| T5 | Ruído: ligar a máquina/motor próxima | Erros de CRC < 0,01 %, sem falsos alarmes |
| T6 | Vibração mecânica na montagem por 1 h | Nenhuma desconexão |
| T7 | `WAVE` nos 6 nós simultaneamente por 10 min | Perda de frames < 0,1 % |
| T8 | Operação contínua por 72 h | Sem vazamento de memória, sem travamentos, uptime contínuo |
| T9 | Retirar o sensor de temperatura com o nó ligado | `temp_q = ruim` e `FAULT`; front mostra "sensor ausente", não um valor falso |
| T10 | Calibração: sensores num banho/bloco a 40, 60 e 80 °C | Desvio dentro da tolerância do sensor escolhido |

---

## 7. Riscos

| Risco | Impacto | Mitigação |
| :--- | :--- | :--- |
| Sensores a mais de 3–5 m da Pi | USB instável | Trocar para **RS-485** (até 1200 m) com transceptores, mantendo o mesmo protocolo COBS/CRC |
| Laço de terra com as máquinas | Ruído, queima de porta | Isoladores USB, montagem isolada |
| Conector solto por vibração | Perda de dados | USB-C, alívio de tensão, cola/trava |
| Backfeed do hub | Pi instável | Hub sem backfeed ou corte de VBUS |
| ESP32 de modelos misturados | Nomes de porta e reset diferentes | Padronizar o modelo nos 6 |

---

## 8. Decisões Pendentes

| # | Decisão | Padrão sugerido |
| :--- | :--- | :--- |
| **C1** | Placa: ESP32 DevKit (CP2102) ou ESP32-S3 (USB nativo)? | ESP32 DevKit **com CP2102** (mais comum; evitar CH340 genérico) |
| **C2** | Sensor de temperatura | DS18B20 inox para começar; PT100 + MAX31865 se houver exigência de precisão |
| **C3** | Acelerômetro e grandeza (g ou mm/s ISO 20816); FFT no ESP32 ou na Pi? | ADXL345 via SPI, RMS em `g`, FFT na Pi sob demanda |
| **C4** | Distância e local de montagem dos sensores (máquinas com inversor?) | ≤ 3 m, avaliar necessidade de isolador |
| **C5** | Linguagem do serviço na Pi | Python + FastAPI |
| **C6** | Taxa de resumo e de amostragem | `DATA` a cada **5 s (0,2 Hz)**, acelerômetro a 1600 Hz |
