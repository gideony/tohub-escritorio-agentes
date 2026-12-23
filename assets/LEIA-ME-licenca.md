> para `assets/LEIA-ME-licenca.md`.

## Origem

Arte **100% original do projeto**, desenhada pixel a pixel por código
gerador próprio (polígonos rasterizados sem antialiasing, textura e
contorno manuais; personagem em grade lógica de blocos 2×2, paleta fechada,
alpha binário). Nenhum PNG de terceiros foi copiado, traçado ou usado como
base — nenhum pacote comercial, gratuito ou CC0 externo faz parte destes
assets. Apenas o estilo/escala geral de baia isométrica serviu de
referência visual. Sem vetor/SVG: os assets são PNG com transparência, sem
metadados embutidos.

## Licença: MIT

Uso, cópia, modificação e distribuição livres, com o aviso de copyright —
a mesma licença do código, no arquivo `LICENSE` da raiz do projeto.

Copyright (c) 2026 Gideony Ewerton Peixoto Silva / ToHub.

## O que são os sprites

- **Baia** — peças em canvas comum de 360×300 com a mesma âncora: sobrepor
  em (0, 0) monta a baia. Ordem de desenho: `piso` → `divisoria-esq` →
  `divisoria-dir` → `mesa` → `monitores` → `teclado` (inclui o mouse) →
  `planta` → personagem sentado → `cadeira-costas` (ou `cadeira-frente`
  para cadeira vazia virada para a câmera, no lugar da de costas).
- **Personagem** — proporção humana adulta (cabeça ≈ 24% da altura):
  `sentado` (124×112, digitando; na baia 360×300, colar em (88, 84)) e
  em pé/andando (92×112) nas quatro direções isométricas — `pe-NE/NO/SE/SO`
  e `anda-{NE,NO,SE,SO}-{1..4}`. NE/NO são costas 3/4 (subindo na tela),
  SE/SO frente 3/4 (descendo). Âncora nos pés: (46, 110) do sprite;
  desenhar em (x−46, y−110) põe os pés no ponto (x, y) da cena, sem
  deslocamento por frame (os frames de passagem 2 e 4 ficam 2px acima de
  propósito — é o ciclo de andar, não pulo; não "corrigir" alinhando pela
  sola).
- **Variações por agente** — recolorização por troca exata de RGB da paleta
  fechada, feita uma vez no build (nunca filtro/tint em runtime), mantendo
  alpha, bbox e o contorno `#261e22` intocados.

Imagens de conferência (sheet do personagem, compostos lado a lado) são só
para revisão visual e **não** devem ir para produção.

## Uso correto

- Escalar sempre com nearest-neighbor (`image-rendering: pixelated`);
  nunca suavizar, senão o pixel-art borra e as bordas sangram.
- Posições e escalas inteiras sempre que possível; gutter de 2px se os
  frames forem reunidos num atlas.
- Trocar o frame de andar a ~8–10 fps; o sentado é frame único.
