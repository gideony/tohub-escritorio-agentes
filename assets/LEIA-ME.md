# Assets — Escritório dos Agentes (atlas de sprites)

Arte **100% original do projeto ToHub**, desenhada por código pixel a pixel
(polígonos rasterizados sem antialiasing, textura e contorno manuais).
Nenhum PNG de terceiros foi copiado, traçado ou usado como base — apenas o
estilo/escala geral de baia isométrica serviu de referência visual. Sem
vetor/SVG: os assets são PNG/WebP com transparência, num atlas único.

**Licença: MIT** — uso, cópia, modificação e distribuição livres, com o
aviso de copyright. Copyright (c) 2026 Gideony Ewerton Peixoto Silva / ToHub.

## Arquivos

| Arquivo | O que é |
|---|---|
| `atlas.png` | Atlas único com todos os sprites (368), recortados (trim) com gutter de 2px e extrude de 1px |
| `atlas.webp` | Mesmo atlas em WebP lossless (pixel-idêntico ao PNG; usar com fallback p/ PNG) |
| `atlas.json` | Retângulos e âncoras de cada sprite + mapa dos 14 agentes |
| `gerar_assets.py` | Gerador reprodutível (Python 3 + Pillow); lê a baia v5 aprovada e `../agents.json` |

## Origem

- **Baia v5 aprovada** (`tohub-escritorio-agentes-prints/baia-v5/`): piso,
  divisórias, mesa, teclado, planta (canvas 360×300, âncora 0,0) e o
  personagem (sentado + pé/andando em 4 direções, 21 frames).
- **Ajustes pedidos nesta entrega**, mesmo estilo/silhueta: o 2º monitor
  ficou menos de perfil (tela projetada ~24px → ~37px, com espessura
  traseira e linhas de código na tela) e o encosto da cadeira ganhou volume
  (painel acolchoado, faixa de luz/sombra, costuras, apoio de cabeça).
- **14 agentes**: variantes recoloridas em build-time por troca exata da
  paleta fechada do personagem (roupa/pele/cabelo das cores de
  `agents.json`, calça/camisa/sapato variando por agente) + cadeira
  (costas/frente) gerada na cor de cada agente. Recolorir muda cor, não
  silhueta: penteado/corpo são os mesmos nos 14.
- **Extras originais** no mesmo estilo/escala: `extras/whiteboard`,
  `extras/mesa-reuniao`, `extras/cadeira-reuniao-costas`,
  `extras/cadeira-reuniao-frente`, `extras/bancada-cafe`,
  `extras/cafeteira`, `extras/sofa`, `extras/poltrona`, `extras/mesa-cafe`,
  `extras/mesa-direcao`, `extras/estante`, `extras/planta-chao`,
  `extras/piso-corredor`, `extras/piso-claro`, `extras/piso-escuro`,
  `extras/alerta-bloqueado`.

## Como o front usa

Cada entrada de `sprites` no `atlas.json` tem `x, y, w, h` (retângulo no
atlas) e `anchor` (ponto do sprite recortado que coincide com o ponto de
posicionamento na cena). Desenhar com nearest-neighbor
(`imageSmoothingEnabled = false` / `image-rendering: pixelated`), escala
inteira sempre que possível:

```js
const s = atlasJson.sprites[chave];
ctx.drawImage(atlasImg, s.x, s.y, s.w, s.h,
              px - s.anchor[0] * escala, py - s.anchor[1] * escala,
              s.w * escala, s.h * escala);
```

Âncoras por grupo:

- **Móveis da baia e cadeiras** (`piso`, `divisoria-*`, `mesa`, `monitores`,
  `teclado`, `planta`, `cadeira-*`, `agentes/<id>/cadeira-*`): âncora na
  origem da baia 360×300 — desenhar todos no mesmo `(px, py)`, na ordem de
  `baia.ordem` do JSON, monta a baia. O personagem sentado vai em
  `(px + 88, py + 84)` (`baiaOffset` de cada sprite `sentado`), antes da
  cadeira de costas. Cadeira vazia: `cadeira-frente` no lugar da de costas.
- **Personagem em pé/andando** (`personagem/*`, `agentes/<id>/pe-*`,
  `agentes/<id>/anda-*`): âncora nos pés — `(px, py)` é onde os pés pisam.
  Andar: alternar os 4 frames da direção a ~8–10 fps, sem deslocar por
  frame (os frames 2/4 já vêm 2px acima, é o ciclo de andar).
- **Extras**: âncora no piso, centro da base — `(px, py)` é o ponto do chão
  sob o móvel. Exceções: `extras/cafeteira` (âncora na base, p/ pousar no
  tampo da bancada: ex. `bancada + (46, -34)` em escala 1),
  `extras/alerta-bloqueado` (âncora no centro do selo, p/ flutuar sobre o
  agente) e os `extras/piso-*` (tile 116×52, âncora no centro; ladrilhar
  com deslocamentos `(58, 26)` e `(-58, 26)` por tile).

Escala/projeção: tile isométrico 58×26, tampo da mesa a 42px do piso,
assento a 30px, personagem em pé ~110px (tudo em escala 1).

O mapa `agentes` do JSON lista, por id de `agents.json`, as chaves de
`sentado`, `pe` (4 direções), `anda` (4 direções × 4 frames) e das
cadeiras, além das cores usadas.

## Regenerar

```bash
python3 gerar_assets.py            # usa a baia v5 em ~/workspace/...-prints/baia-v5
python3 gerar_assets.py --origem /caminho/da/baia-v5
```

Determinístico: mesma entrada, mesmo atlas. O runtime só precisa de
`atlas.png` (ou `.webp`) + `atlas.json`.
