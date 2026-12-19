# osu! Skin Studio Web (100% Local & Offline)

Aplicação web local para visualizar, editar, misturar, recolorir e exportar skins do **osu!**, construída em **HTML, CSS e JavaScript puro (ES Modules)** — sem `.exe`, sem Node.js, sem Python e sem acesso à internet.

## Como executar

1. Dê um duplo clique em **`start.bat`**.
2. Um servidor HTTP mínimo em PowerShell (`.NET TcpListener`) será iniciado **apenas em loopback local (`http://127.0.0.1:8765/`)** e abrirá automaticamente no navegador.
3. Para encerrar, feche a janela do terminal ou pressione `Ctrl+C`.

## Principais recursos

- **Montar Skin**: 24+ slots organizados (Hit Objects, Cursor, Sliders, Screens, Sounds, HUD) com miniaturas `@2x`, player de áudio que **reinicia sem sobreposição** ao clicar novamente (com botão `■` dedicado) e troca em lote de todos os sons ou hitsounds.
- **Preview de Gameplay (16:9 `1280×720`)**:
  - Palco fiel ao `512×384` do osu! com fórmulas reais de **CS** / **AR**, sliders sombreados em offscreen canvas, slider ball com velocidade constante, follow points animados e **spinner completo** (`SPIN!`, `metre`, `CLEAR!`, bônus e `RPM` alinhado às coordenadas oficiais do osu!).
  - Sequência de 5 notas exibindo todos os julgamentos (**`300`**, **`100`**, **`50`**, **`miss`** e **`300k`**) com impacto real na **precisão**, combo, HP e *Hit Error Bar*.
  - Modos **Auto** (com opção *Sons no Auto*) e **Jogar (Mouse + `Z`/`X`)**, mods **`HD` / `HR` / `DT`**, timeline arrastável, fundo customizável e tela cheia.
  - Alternador de resolução **`HD (@2x)` vs `SD (1x)`** com contagem ao vivo de sprites.
- **HUD & Números**: Gerador de números `1x` + `@2x` a partir de fontes do sistema ou `.ttf`/`.otf`/`.woff2` customizadas, com gradiente, contorno, brilho e preview de *overlap*.
- **Playfield & Layout**:
  - Ocultar elementos competitivos (PNG transparente `1×1` na exportação).
  - Gerador de borda do playfield (`scorebar-bg.png`).
  - Editor visual de HUD para **osu!lazer** (`MainHUDComponents.json`) com **snap magnético** (bordas/centro da tela com prioridade), botões de alinhamento, grade `3×3` de cantos/centro, **D-pad clicável** e movimento pelas **setas do teclado** (`1px`, `Shift`: `10px`, `Alt`: `0.5px`).
- **skin.ini Bidirecional**: Campos rápidos sincronizados ao vivo com o editor de texto bruto.
- **Arquivos & Substituição Inteligente**: Visualize, baixe, remova ou **substitua** qualquer arquivo individual mantendo o nome base/`@2x` e preservando a extensão real do novo arquivo (ex.: `applause.wav` + `musica.mp3` → `applause.mp3`, removendo o `.wav` antigo).
- **Biblioteca Local & WIPs**: Armazenamento persistente no IndexedDB do navegador, importação por `.osk`, `.zip`, pasta ou *drag-and-drop*, e importação parcial (*Usar partes…*).
- **Recolor Studio**: 5 modos de mistura (incluindo *Tint* que preserva detalhes/brilho) e 7 padrões de gradiente com até 5 cores e pesos ajustáveis.

## Segurança e Privacidade

Consulte [SECURITY.md](SECURITY.md) para detalhes completos sobre as proteções do servidor loopback, `Content-Security-Policy`, prevenção contra XSS, *prototype pollution* e *zip bombs*.

## Licença

Distribuído sob a licença [MIT](LICENSE).
