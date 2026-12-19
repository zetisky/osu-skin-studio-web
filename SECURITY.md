# Política de Segurança / Security Policy

## Arquitetura 100% Local e Transparente

- **Sem executáveis binários (`.exe`)** e sem empacotamento UPX/PyInstaller.
- **Sem dependências externas, sem CDNs e sem requisições de rede**: todo o aplicativo roda em HTML, CSS e ES Modules puros diretamente no navegador.
- **Servidor estático loopback-only (`server.ps1`)**:
  - Escuta exclusivamente em `127.0.0.1` (não aceita conexões externas).
  - Bloqueia *path traversal*, dotfiles/diretórios ocultos (`.git`, `.env`, etc.) e arquivos que não sejam assets web (`.ps1`, `.bat`, `.md`, `LICENSE`).
  - Envia cabeçalhos de proteção: `Content-Security-Policy` restritiva (`default-src 'self'`, `connect-src 'self'`, `object-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: no-referrer`.
- **Defesas no cliente**:
  - Renderização de nomes de skins, arquivos, fontes e WIPs exclusivamente via `.textContent` (prevenção contra XSS).
  - Parser de `skin.ini` protegido contra *prototype pollution* (`Object.create(null)` + bloqueio de `__proto__`/`constructor`/`prototype`).
  - Leitor `.osk`/`.zip` com sanitização de caminhos e limites contra *zip bombs* (máx. 2.500 entradas, 50 MB por arquivo e 250 MB descompactados).

## Reportar uma vulnerabilidade

Como este repositório é privado/pessoal, reporte qualquer problema diretamente por uma Issue privada no repositório ou ao mantenedor.
