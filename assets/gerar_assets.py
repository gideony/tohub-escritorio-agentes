#!/usr/bin/env python3
"""
Gera os assets finais do Escritório dos Agentes: atlas.png (+ atlas.webp
lossless) e atlas.json, em ~/workspace/tohub-escritorio-agentes/assets/.

Arte 100% original do projeto ToHub (MIT, ver LEIA-ME.md nesta pasta):
- móveis/personagem da baia v5 aprovada (sprites em
  ~/workspace/tohub-escritorio-agentes-prints/baia-v5/sprites/, gerados por
  gerar_sprites.py daquela pasta — importado aqui p/ piso/divisórias/mesa/
  teclado/planta; cadeira e monitores são redesenhados aqui com os ajustes
  pedidos: 2º monitor menos de perfil e encosto com volume, mesmo estilo);
- variantes dos 14 agentes recoloridas em build-time (troca exata da paleta
  fechada do personagem + cadeira gerada na cor de cada agente);
- sprites extras originais no mesmo estilo pixel-art isométrico (whiteboard,
  reunião, café, direção, corredor, planta de chão, alerta de bloqueado),
  desenhados por código, sem vetor e sem PNG de terceiros.

Uso:  python3 gerar_assets.py [--origem CAMINHO_DA_PASTA_baia-v5]
Requer Python 3 + Pillow. Escalar sempre com nearest-neighbor.
"""
import argparse
import hashlib
import importlib.util
import json
import os

from PIL import Image, ImageDraw

AQUI = os.path.dirname(os.path.abspath(__file__))
ORIGEM_PADRAO = os.path.expanduser(
    "~/workspace/tohub-escritorio-agentes-prints/baia-v5")
AGENTS_JSON = os.path.join(os.path.dirname(AQUI), "agents.json")

OUTLINE = (44, 42, 51, 255)          # #2c2a33, mesmo dos móveis v5
SOMBRA = (40, 44, 52, 55)


def hx(c):
    c = c.lstrip("#")
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


def shade(c, f):
    return tuple(min(255, max(0, int(v * f))) for v in c[:3]) + (c[3],)


def mix(c, outro, f):
    """Mistura c -> outro por f (0..1)."""
    return tuple(round(c[i] + (outro[i] - c[i]) * f) for i in range(3)) + (255,)


def make_P(ox, oy):
    """Projeção dimétrica da v5: tile 58x26, u=SE, v=SW, z=altura px."""
    def P(u, v, z=0):
        return (round(ox + u * 58 - v * 58), round(oy + u * 26 + v * 26 - z))
    return P


def poly(img, pts, fill, outline=None, width=1):
    d = ImageDraw.Draw(img)
    d.polygon(pts, fill=fill)
    if outline:
        d.line(pts + [pts[0]], fill=outline, width=width, joint="curve")


def line(img, pts, fill, width=1):
    ImageDraw.Draw(img).line(pts, fill=fill, width=width, joint="curve")


def rect(img, box, fill, outline=None):
    ImageDraw.Draw(img).rectangle(box, fill=fill, outline=outline)


def ellipse(img, box, fill, outline=None):
    ImageDraw.Draw(img).ellipse(box, fill=fill, outline=outline)


def speckle(img, seed, dark=0.96, light=1.05, density=0.04):
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            if px[x, y][3] == 0:
                continue
            h = int(hashlib.md5(f"{seed}:{x}:{y}".encode()).hexdigest()[:6], 16)
            r = (h % 1000) / 1000.0
            if r < density / 2:
                px[x, y] = shade(px[x, y], dark)
            elif r < density:
                px[x, y] = shade(px[x, y], light)


def edge_outline(img, color=OUTLINE):
    src = img.copy()
    sp, dp = src.load(), img.load()
    for y in range(img.height):
        for x in range(img.width):
            if sp[x, y][3] == 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if not (0 <= nx < img.width and 0 <= ny < img.height) \
                        or sp[nx, ny][3] == 0:
                    dp[x, y] = color
                    break


def box_iso(img, P, u0, u1, v0, v1, z0, z1, topo, frente, lateral):
    """Caixa isométrica: faces visíveis topo, SW (v=v1) e SE (u=u1)."""
    poly(img, [P(u0, v1, z1), P(u1, v1, z1), P(u1, v1, z0), P(u0, v1, z0)], frente)
    poly(img, [P(u1, v0, z1), P(u1, v1, z1), P(u1, v1, z0), P(u1, v0, z0)], lateral)
    poly(img, [P(u0, v0, z1), P(u1, v0, z1), P(u1, v1, z1), P(u0, v1, z1)], topo)


def sombra_chao(img, P, u0, u1, v0, v1):
    poly(img, [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], SOMBRA)


# ------------------------------------------------- cadeira (encosto c/ volume)
# Mesma silhueta/cores da v5; o encosto ganha painel central acolchoado,
# faixa de luz à esquerda, sombra à direita, costuras e apoio de cabeça —
# deixa de ser chapado sem mudar o estilo aprovado.
CHAIR = (146, 216)


def _base_cadeira(img, metal):
    x, y = CHAIR
    ellipse(img, [x - 34, y - 6, x + 34, y + 8], (40, 44, 52, 60))
    for dx, dy in [(-30, 2), (-16, 7), (2, 9), (20, 6), (30, -1)]:
        line(img, [(x, y - 8), (x + dx, y + dy - 2)], metal, width=4)
        ellipse(img, [x + dx - 3, y + dy - 3, x + dx + 3, y + dy + 3],
                shade(metal, 0.7))
    rect(img, [x - 3, y - 26, x + 3, y - 6], metal)
    rect(img, [x - 9, y - 28, x + 9, y - 24], shade(metal, 0.85))


def _encosto_costas(img, tecido, x, topo, base_y):
    """Encosto visto de costas, com volume (painel + luz/sombra + costuras)."""
    silhueta = [(x - 26, base_y), (x - 26, topo + 10), (x - 20, topo + 2),
                (x - 8, topo - 2), (x + 10, topo), (x + 16, topo + 8),
                (x + 16, base_y)]
    poly(img, silhueta, tecido)
    # sombra do lado direito e luz do lado esquerdo (curvatura)
    poly(img, [(x + 8, topo + 1), (x + 16, topo + 8), (x + 16, base_y),
               (x + 8, base_y)], shade(tecido, 0.84))
    poly(img, [(x - 26, base_y), (x - 26, topo + 10), (x - 20, topo + 2),
               (x - 17, topo + 2), (x - 17, base_y)], shade(tecido, 1.1))
    # painel central acolchoado
    painel = [(x - 15, base_y - 4), (x - 15, topo + 12), (x - 9, topo + 6),
              (x + 5, topo + 6), (x + 9, topo + 12), (x + 9, base_y - 4)]
    poly(img, painel, shade(tecido, 1.06))
    line(img, painel + [painel[0]], shade(tecido, 0.8))
    # apoio de cabeça (faixa superior do painel)
    poly(img, [(x - 15, topo + 16), (x + 9, topo + 16), (x + 9, topo + 12),
               (x + 5, topo + 6), (x - 9, topo + 6), (x - 15, topo + 12)],
         shade(tecido, 1.14))
    line(img, [(x - 15, topo + 16), (x + 9, topo + 16)], shade(tecido, 0.82))
    # costura lombar levemente curva (degraus de pixel)
    for i, dx in enumerate(range(-15, 10, 3)):
        dy = topo + 38 - (2 if -9 <= dx <= 3 else 0)
        line(img, [(x + dx, dy), (x + dx + 2, dy)], shade(tecido, 0.82))
    # pespontos verticais do painel
    for px_ in (x - 13, x + 7):
        for py_ in range(topo + 20, base_y - 8, 5):
            rect(img, [px_, py_, px_ + 1, py_ + 2], shade(tecido, 1.28))
    # barra inferior
    poly(img, [(x - 26, base_y), (x + 16, base_y), (x + 16, base_y + 5),
               (x - 26, base_y + 5)], shade(tecido, 0.78))


def cadeira_costas(cor_hex):
    img = Image.new("RGBA", (360, 300), (0, 0, 0, 0))
    tecido, metal = hx(cor_hex), hx("#5a6b6e")
    x, y = CHAIR
    _base_cadeira(img, metal)
    sy = y - 30
    poly(img, [(x - 24, sy), (x + 8, sy - 12), (x + 34, sy - 2), (x + 4, sy + 9)],
         shade(tecido, 1.05))
    _encosto_costas(img, tecido, x, sy - 52, sy + 6)
    line(img, [(x + 14, sy - 22), (x + 36, sy - 14), (x + 40, sy - 2),
               (x + 30, sy + 4)], metal, width=6)
    line(img, [(x + 14, sy - 22), (x + 34, sy - 16)], shade(metal, 1.2), width=2)
    speckle(img, "cad-costas", 0.96, 1.05, 0.04)
    edge_outline(img)
    return img


def cadeira_frente(cor_hex):
    img = Image.new("RGBA", (360, 300), (0, 0, 0, 0))
    tecido, metal = hx(cor_hex), hx("#5a6b6e")
    x, y = CHAIR
    _base_cadeira(img, metal)
    sy = y - 30
    topo, base_y = sy - 56, sy - 6
    poly(img, [(x - 22, base_y), (x - 22, topo + 10), (x - 15, topo + 2),
               (x - 4, topo - 2), (x + 12, topo), (x + 18, topo + 8),
               (x + 18, base_y)], shade(tecido, 0.94))
    # almofada interna com o mesmo volume do encosto de costas
    painel = [(x - 16, base_y - 4), (x - 16, topo + 12), (x - 10, topo + 6),
              (x + 8, topo + 6), (x + 12, topo + 12), (x + 12, base_y - 4)]
    poly(img, painel, shade(tecido, 1.1))
    poly(img, [(x - 16, base_y - 4), (x - 16, topo + 12), (x - 10, topo + 6),
               (x - 7, topo + 6), (x - 7, base_y - 4)], shade(tecido, 1.18))
    poly(img, [(x + 6, topo + 6), (x + 12, topo + 12), (x + 12, base_y - 4),
               (x + 6, base_y - 4)], shade(tecido, 0.98))
    line(img, painel + [painel[0]], shade(tecido, 0.82))
    line(img, [(x - 16, topo + 16), (x + 12, topo + 16)], shade(tecido, 0.85))
    for i, dx in enumerate(range(-16, 13, 3)):
        dy = topo + 34 - (2 if -10 <= dx <= 4 else 0)
        line(img, [(x + dx, dy), (x + dx + 2, dy)], shade(tecido, 0.88))
    poly(img, [(x - 28, sy - 4), (x + 2, sy - 14), (x + 30, sy - 4),
               (x + 2, sy + 10)], shade(tecido, 1.1))
    poly(img, [(x - 28, sy - 4), (x + 2, sy + 10), (x + 30, sy - 4),
               (x + 30, sy + 1), (x + 2, sy + 15), (x - 28, sy + 1)],
         shade(tecido, 0.8))
    for s in (-1, 1):
        line(img, [(x + s * 20, topo + 34), (x + s * 34, sy - 16),
                   (x + s * 34, sy - 2)], metal, width=5)
    speckle(img, "cad-frente", 0.96, 1.05, 0.04)
    edge_outline(img)
    return img


# ------------------------------------------- monitores (2º menos de perfil)
# Na v5 o 2º monitor ia de (1.80,0.58) a (2.48,0.84): tela projetada com
# ~24px de largura, quase de perfil. Agora (1.76,0.46)->(2.56,0.62): ~37px,
# ainda angulado p/ o usuário, com espessura traseira e conteúdo de código
# na tela p/ ler como monitor. 1º monitor e estilo inalterados.
def _monitor(img, P, cantos, altura=46, conteudo=False):
    (ua, va), (ub, vb) = cantos
    bezel, tela = hx("#1f2a2e"), hx("#2c4f4a")
    b0, b1 = P(ua, va, 49), P(ub, vb, 49)
    t0, t1 = (b0[0], b0[1] - altura), (b1[0], b1[1] - altura)
    um, vm = (ua + ub) / 2, (va + vb) / 2
    poly(img, [P(um - 0.16, vm - 0.1, 42), P(um + 0.16, vm - 0.1, 42),
               P(um + 0.16, vm + 0.14, 42), P(um - 0.16, vm + 0.14, 42)],
         hx("#46545a"))
    cx = round((b0[0] + b1[0]) / 2)
    rect(img, [cx - 3, b0[1] - 2, cx + 3, P(um, vm, 42)[1]], hx("#39464c"))
    if conteudo:  # espessura traseira visível no lado SE
        poly(img, [(b1[0], b1[1]), (b1[0] + 4, b1[1] + 2), (t1[0] + 4, t1[1] + 2),
                   (t1[0], t1[1])], shade(bezel, 0.75))
        poly(img, [(t0[0], t0[1]), (t1[0], t1[1]), (t1[0] + 4, t1[1] + 2),
                   (t0[0] + 4, t0[1] + 2)], shade(bezel, 1.25))
    poly(img, [b0, b1, t1, t0], bezel)
    sb0, sb1 = (b0[0] + 3, b0[1] - 3), (b1[0] - 3, b1[1] - 3)
    st0, st1 = (t0[0] + 3, t0[1] + 3), (t1[0] - 3, t1[1] + 3)
    poly(img, [sb0, sb1, st1, st0], tela)
    if conteudo:
        # linhas de código acompanhando a inclinação da tela
        cores = [hx("#6fb8a4"), hx("#5b8fa8"), hx("#c9a84b"), hx("#7fa89c")]
        for i in range(8):
            f = 0.12 + i * 0.1
            lx0 = st0[0] + (sb0[0] - st0[0]) * f + 3
            ly0 = st0[1] + (sb0[1] - st0[1]) * f
            lx1 = st1[0] + (sb1[0] - st1[0]) * f - 3
            ly1 = st1[1] + (sb1[1] - st1[1]) * f
            recuo = (i % 3) * 3
            fim = 0.35 + (i * 37 % 45) / 100.0
            line(img, [(lx0 + recuo, ly0 + recuo * (ly1 - ly0) / max(1, lx1 - lx0)),
                       (lx0 + (lx1 - lx0) * fim,
                        ly0 + (ly1 - ly0) * fim)], cores[i % 4], width=2)
    else:
        line(img, [(st0[0] + 6, st0[1] + 4), (sb0[0] + 16, sb0[1] - 10)],
             shade(tela, 1.35), width=3)
    line(img, [(sb0[0] + 1, sb0[1] - 4), (sb1[0] - 1, sb1[1] - 4)],
         shade(tela, 0.75), width=2)
    px = img.load()
    lx, ly = b1[0] - 5, b1[1] - 2
    if 0 <= lx < img.width and 0 <= ly < img.height:
        px[lx, ly] = hx("#7fd08a")


def monitores():
    img = Image.new("RGBA", (360, 300), (0, 0, 0, 0))
    P = make_P(180, 130)
    _monitor(img, P, ((0.80, 0.54), (1.66, 0.54)))
    _monitor(img, P, ((1.76, 0.46), (2.56, 0.62)), altura=44, conteudo=True)
    speckle(img, "mon", 0.98, 1.02, 0.02)
    edge_outline(img)
    return img


# ------------------------------------------------------------ sprites extras
# Mesmo estilo/escala da baia v5 (tile 58x26, tampo z=42, assento z=30,
# personagem ~110px). Cada extra tem canvas próprio e âncora no piso
# (centro da base), registrada no atlas.json.
MADEIRA = hx("#c68b5a")
MADEIRA_T, MADEIRA_F, MADEIRA_L = shade(MADEIRA, 1.1), shade(MADEIRA, 0.88), shade(MADEIRA, 0.76)
METAL = hx("#5a6b6e")


def extra_whiteboard():
    """Quadro branco em cavalete c/ rodinhas, plano ao longo do eixo u."""
    img = Image.new("RGBA", (280, 230), (0, 0, 0, 0))
    P = make_P(140, 196)               # âncora: piso, centro sob o quadro
    sombra_chao(img, P, -1.15, 1.15, -0.15, 0.45)
    moldura, quadro = hx("#8a949c"), hx("#eef1ee")
    b0, b1 = P(-1.1, 0, 38), P(1.1, 0, 38)       # base do quadro (z=38)
    t0, t1 = (b0[0], b0[1] - 86), (b1[0], b1[1] - 86)
    # pernas do cavalete + rodinhas
    for (bx, by) in (b0, b1):
        line(img, [(bx + 6, by), (bx + 2, by + 34)], shade(moldura, 0.8), width=4)
        ellipse(img, [bx - 2, by + 32, bx + 7, by + 40], shade(METAL, 0.75))
    cx = round((b0[0] + b1[0]) / 2)
    line(img, [(cx, round((b0[1] + b1[1]) / 2)), (cx - 4, P(0, 0)[1] + 6)],
         shade(moldura, 0.8), width=4)
    ellipse(img, [cx - 9, P(0, 0)[1] + 4, cx, P(0, 0)[1] + 12], shade(METAL, 0.75))
    # espessura + moldura + superfície
    poly(img, [b1, (b1[0] + 5, b1[1] + 3), (t1[0] + 5, t1[1] + 3), t1],
         shade(moldura, 0.7))
    poly(img, [b0, b1, t1, t0], moldura)
    ib0, ib1 = (b0[0] + 5, b0[1] - 5), (b1[0] - 5, b1[1] - 5)
    it0, it1 = (t0[0] + 5, t0[1] + 5), (t1[0] - 5, t1[1] + 5)
    poly(img, [ib0, ib1, it1, it0], quadro)

    def no_quadro(fu, fz):             # fu 0..1 ao longo do quadro, fz altura
        x = ib0[0] + (ib1[0] - ib0[0]) * fu
        y = ib0[1] + (ib1[1] - ib0[1]) * fu - fz
        return (round(x), round(y))

    # título sublinhado + linhas de texto (marcador azul/cinza)
    line(img, [no_quadro(0.06, 68), no_quadro(0.42, 68)], hx("#2f5a8f"), width=3)
    for i, (fu, larg) in enumerate([(0.06, 0.3), (0.06, 0.24), (0.06, 0.34)]):
        line(img, [no_quadro(fu, 56 - i * 9), no_quadro(fu + larg, 56 - i * 9)],
             hx("#7a8a99"), width=2)
    # gráfico de barras + seta subindo
    for i, alt in enumerate((12, 20, 16, 28)):
        p = no_quadro(0.52 + i * 0.09, 8)
        poly(img, [p, no_quadro(0.52 + i * 0.09 + 0.055, 8),
                   no_quadro(0.52 + i * 0.09 + 0.055, 8 + alt),
                   no_quadro(0.52 + i * 0.09, 8 + alt)],
             [hx("#4e8a84"), hx("#5b8fa8"), hx("#b98a3e"), hx("#177a6e")][i])
    line(img, [no_quadro(0.5, 26), no_quadro(0.66, 34), no_quadro(0.8, 44)],
         hx("#c4534b"), width=2)
    # post-its
    for fu, fz, cor in [(0.86, 62, "#e8c97a"), (0.92, 48, "#c46a9a"),
                        (0.84, 36, "#7fd0b8")]:
        p = no_quadro(fu, fz)
        poly(img, [p, (p[0] + 11, p[1] + 5), (p[0] + 11, p[1] + 16),
                   (p[0], p[1] + 11)], hx(cor))
    # bandeja de marcadores
    poly(img, [(b0[0] + 8, b0[1] + 1), (b1[0] - 8, b1[1] + 1),
               (b1[0] - 4, b1[1] + 6), (b0[0] + 12, b0[1] + 6)],
         shade(moldura, 0.85))
    for fu, cor in [(0.3, "#c4534b"), (0.42, "#2f5a8f")]:
        p = no_quadro(fu, -3)
        line(img, [p, (p[0] + 12, p[1] + 5)], hx(cor), width=3)
    speckle(img, "whiteboard", 0.98, 1.02, 0.015)
    edge_outline(img)
    return img, (140, 196)


def extra_mesa_reuniao():
    img = Image.new("RGBA", (380, 280), (0, 0, 0, 0))
    P = make_P(190, 150)
    sombra_chao(img, P, -1.75, 1.75, -0.95, 1.05)
    # bases-painel nas pontas
    for u in (-1.35, 1.15):
        box_iso(img, P, u, u + 0.2, -0.55, 0.55, 0, 38,
                shade(MADEIRA, 0.95), MADEIRA_L, shade(MADEIRA, 0.68))
    # tampo octogonal (cantos chanfrados) com espessura
    def octo(z):
        pts = [(-1.35, -0.85), (1.35, -0.85), (1.7, -0.5), (1.7, 0.5),
               (1.35, 0.85), (-1.35, 0.85), (-1.7, 0.5), (-1.7, -0.5)]
        return [P(u, v, z) for u, v in pts]
    poly(img, octo(38), shade(MADEIRA, 0.82))
    topo = octo(42)
    # saia frontal/lateral entre z38 e z42
    poly(img, [topo[4], topo[5], octo(38)[5], octo(38)[4]], MADEIRA_F)
    poly(img, [topo[3], topo[4], octo(38)[4], octo(38)[3]], MADEIRA_L)
    poly(img, topo, MADEIRA_T)
    for v in (-0.5, -0.15, 0.2, 0.55):
        line(img, [P(-1.45, v, 42), P(1.45, v, 42)], shade(MADEIRA_T, 0.93))
    # papéis, notebook fechado e canecas sobre a mesa
    for (u, v) in [(-0.9, 0.25), (0.55, -0.35)]:
        poly(img, [P(u, v, 43), P(u + 0.42, v, 43), P(u + 0.42, v + 0.3, 43),
                   P(u, v + 0.3, 43)], hx("#eef1ee"))
        line(img, [P(u + 0.06, v + 0.1, 43), P(u + 0.36, v + 0.1, 43)],
             hx("#7a8a99"))
    box_iso(img, P, -0.15, 0.35, -0.55, -0.15, 42, 46,
            hx("#43525a"), hx("#39464c"), hx("#2f3a40"))
    for (u, v, cor) in [(-1.2, -0.3, "#c4534b"), (1.15, 0.35, "#2f5a8f"),
                        (0.15, 0.5, "#177a6e")]:
        p = P(u, v, 42)
        rect(img, [p[0] - 4, p[1] - 8, p[0] + 4, p[1]], hx(cor))
        ellipse(img, [p[0] - 4, p[1] - 10, p[0] + 4, p[1] - 6], shade(hx(cor), 1.2))
    speckle(img, "mesa-reuniao", 0.97, 1.03, 0.035)
    edge_outline(img)
    return img, (190, 150)


def extra_cadeira_reuniao(costas=True, cor="#4a6fa5"):
    """Cadeira simples de reunião (assento z=30). Costas: encosto p/ câmera."""
    img = Image.new("RGBA", (170, 180), (0, 0, 0, 0))
    P = make_P(85, 138)
    tecido = hx(cor)
    sombra_chao(img, P, -0.55, 0.55, -0.45, 0.55)
    for (u, v) in [(-0.38, -0.3), (0.38, -0.3), (-0.38, 0.32), (0.38, 0.32)]:
        p, q = P(u, v, 30), P(u, v, 0)
        line(img, [p, q], shade(METAL, 0.85), width=4)
    v_enc = 0.34 if costas else -0.34     # encosto no lado SW (costas) ou NE
    if not costas:                        # encosto atrás do assento
        b0, b1 = P(-0.42, v_enc, 30), P(0.42, v_enc, 30)
        t0, t1 = (b0[0], b0[1] - 52), (b1[0], b1[1] - 52)
        poly(img, [b0, b1, t1, t0], shade(tecido, 0.92))
        poly(img, [(b0[0] + 5, b0[1] - 5), (b1[0] - 5, b1[1] - 5),
                   (t1[0] - 5, t1[1] + 5), (t0[0] + 5, t0[1] + 5)],
             shade(tecido, 1.08))
    box_iso(img, P, -0.45, 0.45, -0.36, 0.36, 24, 30,
            shade(tecido, 1.1), shade(tecido, 0.85), shade(tecido, 0.75))
    if costas:                            # encosto na frente, com volume
        b0, b1 = P(-0.42, v_enc, 28), P(0.42, v_enc, 28)
        t0, t1 = (b0[0], b0[1] - 54), (b1[0], b1[1] - 54)
        poly(img, [b0, b1, t1, t0], tecido)
        poly(img, [(b0[0] + 5, b0[1] - 4), (b1[0] - 5, b1[1] - 4),
                   (t1[0] - 5, t1[1] + 5), (t0[0] + 5, t0[1] + 5)],
             shade(tecido, 1.07))
        line(img, [(b0[0] + 5, b0[1] - 20), (b1[0] - 5, b1[1] - 20)],
             shade(tecido, 0.85))
    speckle(img, f"cad-reuniao-{costas}", 0.96, 1.05, 0.04)
    edge_outline(img)
    return img, (85, 138)


def extra_bancada_cafe():
    img = Image.new("RGBA", (360, 250), (0, 0, 0, 0))
    P = make_P(180, 168)
    sombra_chao(img, P, -1.6, 1.6, -0.5, 0.65)
    corpo = hx("#6d7f86")
    box_iso(img, P, -1.5, 1.5, -0.42, 0.42, 0, 46,
            shade(corpo, 1.05), corpo, shade(corpo, 0.8))
    # tampo de madeira com beiral
    box_iso(img, P, -1.58, 1.58, -0.5, 0.5, 46, 50,
            MADEIRA_T, MADEIRA_F, MADEIRA_L)
    # portas do armário na face SW + puxadores
    for u in (-1.25, -0.45, 0.35, 1.05):
        poly(img, [P(u, 0.42, 40), P(u + 0.62, 0.42, 40), P(u + 0.62, 0.42, 6),
                   P(u, 0.42, 6)], shade(corpo, 0.92))
        line(img, [P(u + 0.08, 0.42, 36), P(u + 0.3, 0.42, 36)],
             hx("#39464c"), width=2)
    # pia embutida + torneira (lado esquerdo do tampo)
    poly(img, [P(-1.35, -0.28, 50), P(-0.75, -0.28, 50), P(-0.75, 0.25, 50),
               P(-1.35, 0.25, 50)], hx("#9fb2ba"))
    poly(img, [P(-1.28, -0.2, 50), P(-0.82, -0.2, 50), P(-0.82, 0.18, 50),
               P(-1.28, 0.18, 50)], hx("#7d939e"))
    p = P(-1.05, -0.34, 50)
    line(img, [(p[0], p[1]), (p[0], p[1] - 20), (p[0] + 12, p[1] - 20),
               (p[0] + 12, p[1] - 12)], hx("#b9c6cc"), width=4)
    # potes e xícaras no tampo (lado direito; cafeteira é sprite separado)
    for (u, v, cor) in [(0.95, -0.25, "#b07a4f"), (1.25, -0.1, "#8f5f3a")]:
        q = P(u, v, 50)
        rect(img, [q[0] - 6, q[1] - 14, q[0] + 6, q[1]], hx(cor))
        rect(img, [q[0] - 7, q[1] - 17, q[0] + 7, q[1] - 13], shade(hx(cor), 0.8))
    for (u, v, cor) in [(0.55, 0.28, "#c4534b"), (1.35, 0.3, "#2f5a8f")]:
        q = P(u, v, 50)
        rect(img, [q[0] - 4, q[1] - 7, q[0] + 4, q[1]], hx(cor))
        ellipse(img, [q[0] - 4, q[1] - 9, q[0] + 4, q[1] - 5], hx("#eef1ee"))
    speckle(img, "bancada", 0.97, 1.04, 0.035)
    edge_outline(img)
    return img, (180, 168)


def extra_cafeteira():
    """Cafeteira p/ pousar no tampo da bancada (âncora na base, z do tampo).
    Corpo frontal (plano ao longo de u) p/ a jarra ler bem em pixel-art."""
    img = Image.new("RGBA", (120, 130), (0, 0, 0, 0))
    P = make_P(60, 104)
    corpo = hx("#46545c")
    # lateral SE (profundidade) + frente
    f0, f1 = P(-0.34, 0.22, 0), P(0.34, 0.22, 0)
    t0, t1 = (f0[0], f0[1] - 46), (f1[0], f1[1] - 46)
    tras1 = P(0.34, -0.22, 0)
    poly(img, [f1, tras1, (tras1[0], tras1[1] - 46), t1], shade(corpo, 0.75))
    poly(img, [t0, t1, (tras1[0], tras1[1] - 46),
               (P(-0.34, -0.22, 0)[0], P(-0.34, -0.22, 0)[1] - 46)],
         shade(corpo, 1.3))                                     # topo
    poly(img, [f0, f1, t1, t0], corpo)                          # frente

    def na_frente(fu, z):   # fu 0..1 na largura da frente, z altura px
        return (round(f0[0] + (f1[0] - f0[0]) * fu),
                round(f0[1] + (f1[1] - f0[1]) * fu - z))

    # tampa + painel superior com botão e LED
    poly(img, [na_frente(0.04, 46), na_frente(0.96, 46), na_frente(0.96, 40),
               na_frente(0.04, 40)], shade(corpo, 1.18))
    p = na_frente(0.12, 38)
    rect(img, [p[0], p[1], p[0] + 9, p[1] + 4], hx("#5a6b6e"))
    px = img.load()
    q = na_frente(0.8, 37)
    px[q[0], q[1]] = hx("#e08a3c")
    # nicho da jarra (fundo claro) + jarra de vidro com café + alça
    poly(img, [na_frente(0.12, 36), na_frente(0.8, 36), na_frente(0.8, 3),
               na_frente(0.12, 3)], hx("#232d31"))
    poly(img, [na_frente(0.22, 30), na_frente(0.68, 30), na_frente(0.74, 5),
               na_frente(0.18, 5)], hx("#a9c6cc"))
    poly(img, [na_frente(0.2, 20), na_frente(0.71, 20), na_frente(0.74, 5),
               na_frente(0.18, 5)], hx("#4a3226"))
    line(img, [na_frente(0.22, 30), na_frente(0.68, 30)], hx("#d7e6ea"), width=2)
    a, b, c = na_frente(0.7, 24), na_frente(0.86, 18), na_frente(0.74, 8)
    line(img, [a, b, c], hx("#1c2126"), width=3)
    # bico acima da jarra + vapor
    poly(img, [na_frente(0.38, 34), na_frente(0.54, 34), na_frente(0.5, 29),
               na_frente(0.42, 29)], shade(corpo, 1.25))
    for dx, dy, alt in [(-8, -56, 7), (0, -62, 9), (8, -56, 7)]:
        rect(img, [60 + dx, 104 + dy, 60 + dx + 2, 104 + dy + alt],
             (220, 230, 235, 150))
    speckle(img, "cafeteira", 0.97, 1.05, 0.03)
    edge_outline(img)
    return img, (60, 104)


def _sofa(img, P, meia_largura, cor_hex, seed):
    tecido = hx(cor_hex)
    u0, u1 = -meia_largura, meia_largura
    sombra_chao(img, P, u0 - 0.1, u1 + 0.1, -0.55, 0.65)
    # encosto (fundo, v=-0.45) com almofadas
    box_iso(img, P, u0, u1, -0.48, -0.22, 18, 58,
            shade(tecido, 1.12), tecido, shade(tecido, 0.8))
    n = 2 if meia_largura > 0.9 else 1
    for i in range(n):
        a = u0 + 0.12 + i * (2 * meia_largura - 0.24) / n
        b = u0 + 0.12 + (i + 1) * (2 * meia_largura - 0.24) / n - 0.06
        poly(img, [P(a, -0.22, 54), P(b, -0.22, 54), P(b, -0.22, 30),
                   P(a, -0.22, 30)], shade(tecido, 1.08))
    # assento com almofadas
    box_iso(img, P, u0, u1, -0.22, 0.45, 8, 28,
            shade(tecido, 1.15), shade(tecido, 0.9), shade(tecido, 0.78))
    for i in range(n):
        a = u0 + 0.12 + i * (2 * meia_largura - 0.24) / n
        b = u0 + 0.12 + (i + 1) * (2 * meia_largura - 0.24) / n - 0.06
        poly(img, [P(a, -0.14, 29), P(b, -0.14, 29), P(b, 0.38, 29),
                   P(a, 0.38, 29)], shade(tecido, 1.2))
    # braços
    for (a, b) in [(u0 - 0.02, u0 + 0.2), (u1 - 0.2, u1 + 0.02)]:
        box_iso(img, P, a, b, -0.48, 0.48, 8, 44,
                shade(tecido, 1.18), shade(tecido, 0.95), shade(tecido, 0.8))
    for (u, v) in [(u0 + 0.1, 0.4), (u1 - 0.1, 0.4)]:
        p, q = P(u, v, 8), P(u, v, 0)
        line(img, [p, q], hx("#4a3226"), width=4)
    speckle(img, seed, 0.96, 1.05, 0.04)
    edge_outline(img)


def extra_sofa():
    img = Image.new("RGBA", (330, 220), (0, 0, 0, 0))
    _sofa(img, make_P(165, 150), 1.25, "#4e8a84", "sofa")
    return img, (165, 150)


def extra_poltrona():
    img = Image.new("RGBA", (220, 200), (0, 0, 0, 0))
    _sofa(img, make_P(110, 138), 0.62, "#b07a4e", "poltrona")
    return img, (110, 138)


def extra_mesa_cafe():
    img = Image.new("RGBA", (230, 170), (0, 0, 0, 0))
    P = make_P(115, 108)
    sombra_chao(img, P, -0.85, 0.85, -0.5, 0.6)
    for (u, v) in [(-0.65, -0.32), (0.65, -0.32), (-0.65, 0.32), (0.65, 0.32)]:
        line(img, [P(u, v, 22), P(u, v, 0)], shade(MADEIRA, 0.7), width=4)
    box_iso(img, P, -0.8, 0.8, -0.45, 0.45, 18, 23,
            MADEIRA_T, MADEIRA_F, MADEIRA_L)
    # livro + caneca
    box_iso(img, P, -0.5, -0.05, -0.2, 0.15, 23, 27,
            hx("#7a5a96"), hx("#6a4a96"), hx("#4e3572"))
    p = P(0.42, 0.12, 23)
    rect(img, [p[0] - 4, p[1] - 8, p[0] + 4, p[1]], hx("#c4534b"))
    ellipse(img, [p[0] - 4, p[1] - 10, p[0] + 4, p[1] - 6], hx("#eef1ee"))
    speckle(img, "mesa-cafe", 0.97, 1.04, 0.035)
    edge_outline(img)
    return img, (115, 108)


def extra_mesa_direcao():
    """Mesa executiva maior que a da baia, painel frontal + gaveteiros."""
    img = Image.new("RGBA", (400, 290), (0, 0, 0, 0))
    P = make_P(200, 160)
    sombra_chao(img, P, -1.9, 1.9, -0.9, 1.05)
    escura = hx("#8a5f3a")
    # gaveteiros laterais
    for (a, b) in [(-1.75, -1.05), (1.05, 1.75)]:
        box_iso(img, P, a, b, -0.7, 0.7, 0, 40,
                shade(escura, 1.05), escura, shade(escura, 0.78))
        for z in (30, 18):
            line(img, [P(a + 0.08, 0.7, z), P(b - 0.08, 0.7, z)],
                 shade(escura, 0.75))
            line(img, [P((a + b) / 2 - 0.14, 0.7, z + 5),
                       P((a + b) / 2 + 0.14, 0.7, z + 5)], hx("#d9b84a"), width=2)
    # painel frontal recuado (vão dos joelhos atrás dele p/ quem senta)
    poly(img, [P(-1.05, 0.45, 40), P(1.05, 0.45, 40), P(1.05, 0.45, 8),
               P(-1.05, 0.45, 8)], shade(escura, 0.88))
    poly(img, [P(-0.85, 0.45, 34), P(0.85, 0.45, 34), P(0.85, 0.45, 14),
               P(-0.85, 0.45, 14)], shade(escura, 0.97))
    # tampo grande com beiral
    box_iso(img, P, -1.9, 1.9, -0.85, 0.85, 40, 45,
            shade(escura, 1.22), shade(escura, 1.02), shade(escura, 0.88))
    for v in (-0.55, -0.2, 0.15, 0.5):
        line(img, [P(-1.8, v, 45), P(1.8, v, 45)], shade(escura, 1.14))
    # monitor executivo + teclado + papéis + luminária
    _monitor_dir(img, P)
    poly(img, [P(-0.45, 0.28, 47), P(0.25, 0.28, 47), P(0.25, 0.55, 47),
               P(-0.45, 0.55, 47)], hx("#43525a"))
    poly(img, [P(0.75, 0.3, 46), P(1.2, 0.3, 46), P(1.2, 0.62, 46),
               P(0.75, 0.62, 46)], hx("#eef1ee"))
    line(img, [P(0.82, 0.42, 46), P(1.13, 0.42, 46)], hx("#7a8a99"))
    p = P(-1.45, -0.45, 45)
    ellipse(img, [p[0] - 9, p[1] - 4, p[0] + 9, p[1] + 4], hx("#39464c"))
    line(img, [(p[0], p[1] - 2), (p[0] + 4, p[1] - 34), (p[0] + 18, p[1] - 40)],
         hx("#39464c"), width=4)
    poly(img, [(p[0] + 12, p[1] - 48), (p[0] + 26, p[1] - 45),
               (p[0] + 31, p[1] - 33), (p[0] + 9, p[1] - 36)], hx("#d9b84a"))
    line(img, [(p[0] + 9, p[1] - 36), (p[0] + 31, p[1] - 33)], hx("#f2d98a"),
         width=2)
    speckle(img, "mesa-direcao", 0.97, 1.03, 0.03)
    edge_outline(img)
    return img, (200, 160)


def _monitor_dir(img, P):
    """Monitor único centrado na mesa da direção (plano ao longo de u)."""
    bezel, tela = hx("#1f2a2e"), hx("#2c4f4a")
    b0, b1 = P(-0.62, -0.42, 52), P(0.42, -0.42, 52)
    t0, t1 = (b0[0], b0[1] - 50), (b1[0], b1[1] - 50)
    poly(img, [P(-0.28, -0.55, 45), P(0.08, -0.55, 45), P(0.08, -0.3, 45),
               P(-0.28, -0.3, 45)], hx("#46545a"))
    cx = round((b0[0] + b1[0]) / 2)
    rect(img, [cx - 3, b0[1] - 2, cx + 3, P(-0.1, -0.42, 45)[1]], hx("#39464c"))
    poly(img, [b0, b1, t1, t0], bezel)
    sb0, sb1 = (b0[0] + 3, b0[1] - 3), (b1[0] - 3, b1[1] - 3)
    st0, st1 = (t0[0] + 3, t0[1] + 3), (t1[0] - 3, t1[1] + 3)
    poly(img, [sb0, sb1, st1, st0], tela)
    # gráfico na tela
    pts = []
    for i, f in enumerate((0.7, 0.55, 0.62, 0.38, 0.45, 0.25)):
        x = st0[0] + (st1[0] - st0[0]) * (0.08 + i * 0.16)
        y = st0[1] + (sb0[1] - st0[1]) * f + (st1[1] - st0[1]) * (0.08 + i * 0.16)
        pts.append((round(x), round(y)))
    line(img, pts, hx("#7fd0b8"), width=2)


def extra_estante():
    img = Image.new("RGBA", (300, 270), (0, 0, 0, 0))
    P = make_P(150, 212)
    sombra_chao(img, P, -1.25, 1.25, -0.4, 0.35)
    madeira = hx("#a9744a")
    # fundo + laterais + prateleiras (plano ao longo de u, profundidade v)
    b0, b1 = P(-1.15, -0.3, 0), P(1.15, -0.3, 0)
    t0, t1 = (b0[0], b0[1] - 128), (b1[0], b1[1] - 128)
    poly(img, [b0, b1, t1, t0], shade(madeira, 0.72))            # fundo
    # profundidade da lateral SE
    poly(img, [b1, P(1.15, 0.12, 0), (P(1.15, 0.12, 0)[0], P(1.15, 0.12, 0)[1] - 128),
               t1], shade(madeira, 0.85))
    cores_livro = ["#c4534b", "#2f5a8f", "#177a6e", "#b98a3e", "#7a5a96",
                   "#4e8a84", "#a86a7d", "#5d8a6a"]
    for nivel, z_base in enumerate((6, 48, 90)):
        # livros apoiados na prateleira
        u = -1.02
        i = nivel * 3
        while u < 0.55:
            larg = 0.09 + ((i * 37) % 5) * 0.018
            alt = 33 + ((i * 53) % 8)
            p0, p1 = P(u, -0.08, z_base + 4), P(u + larg, -0.08, z_base + 4)
            poly(img, [p0, p1, (p1[0], p1[1] - alt), (p0[0], p0[1] - alt)],
                 hx(cores_livro[i % len(cores_livro)]))
            line(img, [(p0[0] + 2, p0[1] - alt + 5), (p1[0] - 1, p1[1] - alt + 5)],
                 (238, 241, 238, 255))
            u += larg + 0.025
            i += 1
        # caixa/vaso no fim da prateleira
        q = P(0.85, -0.05, z_base + 4)
        if nivel == 1:
            rect(img, [q[0] - 10, q[1] - 20, q[0] + 12, q[1]], hx("#6d7f86"))
            rect(img, [q[0] - 10, q[1] - 20, q[0] + 12, q[1] - 15], hx("#8a949c"))
        else:
            poly(img, [(q[0] - 7, q[1] - 11), (q[0] + 7, q[1] - 11),
                       (q[0] + 5, q[1]), (q[0] - 5, q[1])], hx("#b07a4f"))
            for dx, dy in [(-5, -18), (5, -18), (0, -25)]:
                poly(img, [(q[0] + dx, q[1] + dy - 6), (q[0] + dx + 5, q[1] + dy),
                           (q[0] + dx, q[1] + dy + 5), (q[0] + dx - 5, q[1] + dy)],
                     hx("#3f9e6e"))
        # tábua da prateleira
        box_iso(img, P, -1.15, 1.15, -0.3, 0.12, z_base, z_base + 4,
                shade(madeira, 1.12), madeira, shade(madeira, 0.85))
    # topo + montantes frontais
    box_iso(img, P, -1.18, 1.18, -0.33, 0.15, 128, 133,
            shade(madeira, 1.15), madeira, shade(madeira, 0.85))
    for u in (-1.15, 1.08):
        p0, p1 = P(u, 0.12, 0), P(u + 0.07, 0.12, 0)
        poly(img, [p0, p1, (p1[0], p1[1] - 128), (p0[0], p0[1] - 128)], madeira)
    speckle(img, "estante", 0.97, 1.04, 0.03)
    edge_outline(img)
    return img, (150, 212)


def extra_planta_chao():
    img = Image.new("RGBA", (140, 190), (0, 0, 0, 0))
    P = make_P(70, 168)
    sombra_chao(img, P, -0.4, 0.4, -0.3, 0.4)
    x, y = P(0, 0)
    vaso, vaso_s = hx("#a85a4e"), hx("#84453c")
    poly(img, [(x - 17, y - 30), (x + 17, y - 30), (x + 12, y), (x - 12, y)], vaso)
    rect(img, [x - 19, y - 37, x + 19, y - 29], vaso_s)
    line(img, [(x - 15, y - 16), (x + 15, y - 16)], vaso_s)
    line(img, [(x, y - 34), (x - 2, y - 78)], hx("#4a6b3a"), width=5)
    verde, verde_c, verde_e = hx("#3f9e6e"), hx("#5cb984"), hx("#2d7a52")
    folhas = [(-26, -62, 15, verde_e), (26, -62, 15, verde), (-18, -84, 16, verde),
              (18, -84, 16, verde_c), (-8, -104, 15, verde_c), (10, -102, 14, verde),
              (0, -122, 15, verde_c)]
    for dx, dy, tam, cor in folhas:
        cx, cy = x + dx, y + dy
        line(img, [(x - 2, y - 72), (cx, cy + 6)], hx("#4a6b3a"), width=3)
        poly(img, [(cx, cy - tam), (cx + tam - 4, cy), (cx, cy + tam - 6),
                   (cx - tam + 4, cy)], cor)
        line(img, [(cx, cy - tam + 3), (cx, cy + tam - 9)], shade(cor, 0.78))
    speckle(img, "planta-chao", 0.95, 1.06, 0.05)
    edge_outline(img)
    return img, (70, 168)


def extra_piso_tile(cor_hex, seed, faixa=False):
    """Tile isométrico 116x52 (1 tile), âncora no centro; ladrilha por
    deslocamentos (58,26)/(-58,26)."""
    img = Image.new("RGBA", (116, 52), (0, 0, 0, 0))
    pts = [(58, 0), (115, 26), (58, 51), (0, 26)]
    poly(img, pts, hx(cor_hex))
    if faixa:  # filete central do corredor (eixo SE)
        line(img, [(29, 13), (87, 39)], shade(hx(cor_hex), 1.22), width=3)
        line(img, [(29, 13), (87, 39)], shade(hx(cor_hex), 0.82), width=1)
    line(img, pts + [pts[0]], shade(hx(cor_hex), 0.82))
    speckle(img, seed, 0.95, 1.05, 0.06)
    return img, (58, 26)


def extra_alerta_bloqueado():
    """Selo octogonal de bloqueado (p/ flutuar sobre o agente), âncora centro."""
    img = Image.new("RGBA", (56, 56), (0, 0, 0, 0))
    cx, cy, r = 28, 28, 24
    pts = [(cx - 10, cy - r), (cx + 10, cy - r), (cx + r, cy - 10),
           (cx + r, cy + 10), (cx + 10, cy + r), (cx - 10, cy + r),
           (cx - r, cy + 10), (cx - r, cy - 10)]
    poly(img, [(x, y + 3) for x, y in pts], (40, 44, 52, 90))     # sombra
    poly(img, pts, hx("#c4534b"))
    inner = [(cx - 8, cy - 19), (cx + 8, cy - 19), (cx + 19, cy - 8),
             (cx + 19, cy + 8), (cx + 8, cy + 19), (cx - 8, cy + 19),
             (cx - 19, cy + 8), (cx - 19, cy - 8)]
    poly(img, inner, hx("#d96a5e"))
    rect(img, [cx - 3, cy - 13, cx + 3, cy + 4], hx("#f4f6f2"))   # "!"
    rect(img, [cx - 3, cy + 8, cx + 3, cy + 14], hx("#f4f6f2"))
    speckle(img, "alerta", 0.97, 1.04, 0.03)
    edge_outline(img)
    return img, (28, 28)


EXTRAS = {
    "extras/whiteboard": extra_whiteboard,
    "extras/mesa-reuniao": extra_mesa_reuniao,
    "extras/cadeira-reuniao-costas": lambda: extra_cadeira_reuniao(True),
    "extras/cadeira-reuniao-frente": lambda: extra_cadeira_reuniao(False),
    "extras/bancada-cafe": extra_bancada_cafe,
    "extras/cafeteira": extra_cafeteira,
    "extras/sofa": extra_sofa,
    "extras/poltrona": extra_poltrona,
    "extras/mesa-cafe": extra_mesa_cafe,
    "extras/mesa-direcao": extra_mesa_direcao,
    "extras/estante": extra_estante,
    "extras/planta-chao": extra_planta_chao,
    "extras/piso-corredor": lambda: extra_piso_tile("#5b6f89", "piso-corredor", True),
    "extras/piso-claro": lambda: extra_piso_tile("#b7ae9e", "piso-claro"),
    "extras/piso-escuro": lambda: extra_piso_tile("#a29885", "piso-escuro"),
    "extras/alerta-bloqueado": extra_alerta_bloqueado,
}



# ------------------------------------------- correção dos braços (v7)
# Pedido do Gideony nos prints v6: "Ajusta os braços enormes". Nos frames
# originais a mão em pé chegava a y=89 num personagem de 110px (ombro em
# y~32: braço = 52% da altura, até o joelho) e o sentado esticava o braço
# quase reto até o teclado. Aqui os braços são redesenhados em proporção
# humana (ponta dos dedos ~y=76 em pé, ~40% da altura; sentado com cotovelo
# dobrado e mãos juntas sobre o teclado), só com cores da paleta fechada
# original — a recolorização dos 14 agentes continua exata. Âncoras,
# canvas e pés não mudam.
_ROUPA = {(38, 150, 134, 255), (23, 122, 110, 255), (16, 92, 84, 255)}
_PELE = {(190, 130, 92, 255), (166, 106, 72, 255),
         (138, 84, 54, 255), (120, 66, 48, 255)}
_CONTORNO_P = (38, 30, 34, 255)
_R_LUZ, _R_BASE, _R_SOMBRA = (38, 150, 134, 255), (23, 122, 110, 255), (16, 92, 84, 255)
_P_LUZ, _P_BASE, _P_SOMBRA = (190, 130, 92, 255), (166, 106, 72, 255), (138, 84, 54, 255)


def _limpar_residuos(img, minimo=40):
    """Remove ilhotas de contorno deixadas pelos braços antigos."""
    px = img.load()
    visto = [[False] * img.width for _ in range(img.height)]
    for y in range(img.height):
        for x in range(img.width):
            if not px[x, y][3] or visto[y][x]:
                continue
            pilha, comp = [(x, y)], []
            visto[y][x] = True
            while pilha:
                cx, cy = pilha.pop()
                comp.append((cx, cy))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if (0 <= nx < img.width and 0 <= ny < img.height
                            and px[nx, ny][3] and not visto[ny][nx]):
                        visto[ny][nx] = True
                        pilha.append((nx, ny))
            if len(comp) < minimo:
                for cx, cy in comp:
                    px[cx, cy] = (0, 0, 0, 0)
    return img


def _braco(d, pontos, largura, base, luz):
    d.line(pontos, fill=_CONTORNO_P, width=largura + 4, joint="curve")
    d.line(pontos, fill=base, width=largura, joint="curve")
    d.line([(x - 2, y) for x, y in pontos], fill=luz, width=2, joint="curve")


def _mao(d, cx, cy):
    d.rounded_rectangle([cx - 6, cy - 4, cx + 6, cy + 8], radius=4,
                        fill=_P_BASE, outline=_CONTORNO_P, width=2)
    d.rectangle([cx - 4, cy - 2, cx, cy + 2], fill=_P_LUZ)
    d.line([cx + 2, cy + 2, cx + 2, cy + 6], fill=_P_SOMBRA, width=2)


def corrigir_bracos(nome, img):
    if "-SO" in nome or "-NO" in nome:
        # SO/NO são espelhos exatos de SE/NE: corrige espelhado e volta
        espelhado = corrigir_bracos(nome.replace("-SO", "-SE").replace("-NO", "-NE"),
                                     img.transpose(Image.FLIP_LEFT_RIGHT))
        return espelhado.transpose(Image.FLIP_LEFT_RIGHT)
    img = img.copy()
    px = img.load()
    d = ImageDraw.Draw(img)
    if nome == "sentado":
        # apaga os braços esticados (roupa/pele à direita do tronco)
        for y in range(24, 66):
            for x in range(52, img.width):
                if px[x, y] in _ROUPA | _PELE:
                    px[x, y] = (0, 0, 0, 0)
        for y in range(24, 66):
            for x in range(52, img.width):
                if px[x, y] == _CONTORNO_P and not any(
                        px[x + dx, y + dy] in _ROUPA
                        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
                        if 0 <= x + dx < img.width and 0 <= y + dy < img.height):
                    px[x, y] = (0, 0, 0, 0)
        # braço longe (atrás, mais escuro): ombro -> cotovelo -> teclado
        _braco(d, [(48, 34), (62, 56), (88, 60), (100, 58)], 7, _R_SOMBRA, _R_SOMBRA)
        _mao(d, 104, 56)
        # braço perto: cotovelo dobrado, antebraço curto até o teclado
        _braco(d, [(40, 36), (54, 60), (76, 62), (86, 60)], 8, _R_BASE, _R_LUZ)
        _mao(d, 90, 58)
        return _limpar_residuos(img)
    # em pé / andando: apaga braços e barra do blazer abaixo da cintura,
    # redesenha a barra e braços curtos com balanço conforme o frame
    dy = 2 if nome.endswith(("-2", "-4")) else 0   # frame de passagem
    for y in range(54 + dy, img.height):
        for x in range(img.width):
            if px[x, y] in _ROUPA | _PELE:
                px[x, y] = (0, 0, 0, 0)
    # barra do blazer (tronco), sem cobrir as pernas
    d.polygon([(34, 52 + dy), (58, 52 + dy), (56, 68 + dy), (46, 64 + dy),
               (36, 68 + dy)], fill=_R_BASE, outline=_CONTORNO_P, width=2)
    d.polygon([(32, 52 + dy), (44, 52 + dy), (42, 66 + dy), (34, 68 + dy)],
              fill=_R_LUZ)
    d.polygon([(52, 52 + dy), (60, 52 + dy), (58, 68 + dy), (50, 65 + dy)],
              fill=_R_SOMBRA)
    if nome.endswith("-1"):      # um braço à frente, outro atrás
        _braco(d, [(30, 38), (26, 54), (28, 66)], 8, _R_SOMBRA, _R_SOMBRA)
        _mao(d, 28, 68)
        _braco(d, [(60, 38), (58, 54), (52, 66)], 8, _R_BASE, _R_LUZ)
        _mao(d, 50, 68)
    elif nome.endswith("-3"):    # balanço oposto
        _braco(d, [(30, 38), (28, 54), (34, 66)], 8, _R_BASE, _R_LUZ)
        _mao(d, 36, 68)
        _braco(d, [(60, 38), (64, 54), (62, 66)], 8, _R_SOMBRA, _R_SOMBRA)
        _mao(d, 62, 68)
    else:                        # em pé / passagem: braços ao lado do corpo
        _braco(d, [(30, 38 + dy), (26, 54 + dy), (28, 66 + dy)], 8, _R_BASE, _R_LUZ)
        _mao(d, 28, 68 + dy)
        _braco(d, [(60, 38 + dy), (64, 54 + dy), (62, 66 + dy)], 8, _R_SOMBRA, _R_SOMBRA)
        _mao(d, 62, 68 + dy)
    px = img.load()
    pernas = {(62, 72, 102, 255), (44, 52, 78, 255), (33, 39, 61, 255),
              (84, 62, 52, 255), (52, 38, 34, 255)}
    for y in range(78, img.height):
        for x in range(img.width):
            if px[x, y] == _CONTORNO_P and (x < 30 or x > 62) and y < 98 or (
                    px[x, y] == _CONTORNO_P and (x < 32 or x > 60) and not any(
                    px[x + dx, y + dy] in pernas
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
                    if 0 <= x + dx < img.width and 0 <= y + dy < img.height)):
                px[x, y] = (0, 0, 0, 0)
    return _limpar_residuos(img)


# ------------------------------------------- recolorização dos 14 agentes
# Troca exata da paleta fechada do personagem (ver LEIA-ME-personagem.md da
# baia v5). Contorno #261e22 nunca muda. Cores-base vêm de agents.json
# (color/skin/hair); luz/sombra derivam deterministicamente.
PALETA_PERSONAGEM = {
    "roupa": ["#269686", "#177a6e", "#105c54"],        # luz, base, sombra
    "calca": ["#3e4866", "#2c344e", "#21273d"],
    "pele": ["#be825c", "#a66a48", "#8a5436", "#784230"],
    "cabelo": ["#4a3a3c", "#2b2226"],                  # luz, base
    "camisa": ["#f0eee6", "#cdcbc3"],                  # luz, sombra
    "sapato": ["#543e34", "#342622"],                  # base, sombra
}
CALCAs = [["#3e4866", "#2c344e", "#21273d"], ["#4a4a52", "#34343c", "#26262e"],
          ["#5c4a3a", "#46362a", "#33271e"], ["#3a5244", "#2a4034", "#1e3026"]]
CAMISAS = [["#f0eee6", "#cdcbc3"], ["#d6e4f2", "#a9bfd6"], ["#f2e3d6", "#d6bfa9"]]
SAPATOS = [["#543e34", "#342622"], ["#3a3a40", "#232328"]]
# cor da cadeira de cada agente (distinta da roupa dele p/ não sumir sentado)
CADEIRAS = ["#8f3a4e", "#c97a3f", "#4f8a5f", "#2f5a8f", "#c4534b", "#b98a3e",
            "#4e8a84", "#c46a9a", "#5b7a8c", "#374151", "#7a5a96", "#a85a4e",
            "#2f7a6e", "#4a6fa5"]


def mapa_agente(agente, indice):
    roupa = hx(agente["color"])
    pele = hx(agente["skin"])
    cabelo = hx(agente["hair"])
    branco = (255, 255, 255, 255)
    destino = {
        "roupa": [mix(roupa, branco, 0.28), roupa, shade(roupa, 0.72)],
        "calca": [hx(c) for c in CALCAs[indice % len(CALCAs)]],
        "pele": [mix(pele, branco, 0.16), pele, shade(pele, 0.78),
                 shade(pele, 0.6)],
        "cabelo": [mix(cabelo, branco, 0.32), cabelo],
        "camisa": [hx(c) for c in CAMISAS[indice % len(CAMISAS)]],
        "sapato": [hx(c) for c in SAPATOS[indice % len(SAPATOS)]],
    }
    mapa = {}
    for material, origens in PALETA_PERSONAGEM.items():
        for origem, nova in zip(origens, destino[material]):
            mapa[hx(origem)[:3]] = nova
    return mapa


def recolorir(img, mapa):
    out = img.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) in mapa:
                px[x, y] = mapa[(r, g, b)]
    assert out.getbbox() == img.getbbox()
    return out


# ------------------------------------------------------------------- montagem
def carregar_gerar_sprites(origem):
    caminho = os.path.join(origem, "gerar_sprites.py")
    spec = importlib.util.spec_from_file_location("gerar_sprites_v5", caminho)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def coletar(origem):
    """Retorna (sprites, agentes_meta): sprites = lista de dicts com
    chave, img (canvas original), ancora (no canvas original), extra opcional."""
    sprites = []

    def add(chave, img, ancora, **extra):
        sprites.append(dict(chave=chave, img=img, ancora=ancora, **extra))

    gs = carregar_gerar_sprites(origem)
    pal = dict(gs.PALETAS["padrao"])
    # móveis da baia (canvas 360x300, âncora 0,0: sobrepor monta a baia)
    add("piso", gs.piso(pal), (0, 0))
    add("divisoria-esq", gs.divisoria(pal, "esq"), (0, 0))
    add("divisoria-dir", gs.divisoria(pal, "dir"), (0, 0))
    add("mesa", gs.mesa(pal), (0, 0))
    add("monitores", monitores(), (0, 0))                    # 2º monitor ajustado
    add("teclado", gs.teclado(pal), (0, 0))
    add("planta", gs.planta(pal), (0, 0))
    add("cadeira-costas", cadeira_costas(pal["cadeira"]), (0, 0))   # encosto c/ volume
    add("cadeira-frente", cadeira_frente(pal["cadeira"]), (0, 0))

    # personagem base (21 frames)
    pasta = os.path.join(origem, "sprites", "personagem")
    frames = ["sentado"] + [f"pe-{d}" for d in ("NE", "SE", "SO", "NO")] + \
        [f"anda-{d}-{i}" for d in ("NE", "SE", "SO", "NO") for i in range(1, 5)]
    base = {}
    for nome in frames:
        img = Image.open(os.path.join(pasta, nome + ".png")).convert("RGBA")
        img = corrigir_bracos(nome, img)   # braços em proporção humana (v7)
        base[nome] = img
        if nome == "sentado":
            add("personagem/sentado", img, (0, 0), baiaOffset=[98, 84])
        else:
            add(f"personagem/{nome}", img, (46, 110))        # âncora nos pés

    # variantes dos 14 agentes (personagem recolorido + cadeira na cor dele)
    with open(AGENTS_JSON, encoding="utf-8") as f:
        agentes = json.load(f)["agents"]
    assert len(agentes) == 14
    agentes_meta = {}
    for i, agente in enumerate(agentes):
        aid = agente["id"]
        mapa = mapa_agente(agente, i)
        for nome in frames:
            img = recolorir(base[nome], mapa)
            if nome == "sentado":
                add(f"agentes/{aid}/sentado", img, (0, 0), baiaOffset=[98, 84])
            else:
                add(f"agentes/{aid}/{nome}", img, (46, 110))
        cor_cadeira = CADEIRAS[i]
        add(f"agentes/{aid}/cadeira-costas", cadeira_costas(cor_cadeira), (0, 0))
        add(f"agentes/{aid}/cadeira-frente", cadeira_frente(cor_cadeira), (0, 0))
        agentes_meta[aid] = {
            "nome": agente["name"],
            "roupa": agente["color"], "pele": agente["skin"],
            "cabelo": agente["hair"], "cadeira": cor_cadeira,
            "sentado": f"agentes/{aid}/sentado",
            "pe": {d: f"agentes/{aid}/pe-{d}" for d in ("NE", "SE", "SO", "NO")},
            "anda": {d: [f"agentes/{aid}/anda-{d}-{n}" for n in range(1, 5)]
                     for d in ("NE", "SE", "SO", "NO")},
            "cadeiraCostas": f"agentes/{aid}/cadeira-costas",
            "cadeiraFrente": f"agentes/{aid}/cadeira-frente",
        }

    for chave, fn in EXTRAS.items():
        img, ancora = fn()
        add(chave, img, ancora)
    return sprites, agentes_meta


def empacotar(sprites, largura_max=2048, gutter=2):
    """Shelf packing com trim: atlas.json guarda retângulo + âncora já
    convertida p/ coordenadas do sprite recortado."""
    itens = []
    for s in sprites:
        bbox = s["img"].getbbox()
        assert bbox, s["chave"]
        recorte = s["img"].crop(bbox)
        itens.append(dict(
            chave=s["chave"], img=recorte,
            ancora=[s["ancora"][0] - bbox[0], s["ancora"][1] - bbox[1]],
            sourceSize=list(s["img"].size), trim=[bbox[0], bbox[1]],
            baiaOffset=s.get("baiaOffset")))
    itens.sort(key=lambda it: (-it["img"].height, it["chave"]))
    x = y = gutter
    altura_prateleira = 0
    for it in itens:
        w, h = it["img"].size
        if x + w + gutter > largura_max:
            x = gutter
            y += altura_prateleira + gutter
            altura_prateleira = 0
        it["x"], it["y"] = x, y
        x += w + gutter
        altura_prateleira = max(altura_prateleira, h)
    largura = max(it["x"] + it["img"].width for it in itens) + gutter
    altura = y + altura_prateleira + gutter
    atlas = Image.new("RGBA", (largura, altura), (0, 0, 0, 0))
    for it in itens:
        # extrude de 1px no gutter (evita sangramento se escalar fracionário)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            atlas.alpha_composite(it["img"], (it["x"] + dx, it["y"] + dy))
        atlas.alpha_composite(it["img"], (it["x"], it["y"]))
    return atlas, itens


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--origem", default=ORIGEM_PADRAO,
                    help="pasta baia-v5 com gerar_sprites.py e sprites/")
    args = ap.parse_args()

    sprites, agentes_meta = coletar(args.origem)
    atlas, itens = empacotar(sprites)

    caminho_png = os.path.join(AQUI, "atlas.png")
    caminho_webp = os.path.join(AQUI, "atlas.webp")
    atlas.save(caminho_png, optimize=True)
    atlas.save(caminho_webp, lossless=True, quality=100, method=6)
    # WebP precisa ser pixel-idêntico ao PNG
    conferido = Image.open(caminho_webp).convert("RGBA")
    assert conferido.size == atlas.size
    assert list(conferido.getdata()) == list(atlas.getdata()), "WebP divergiu"

    sprites_json = {}
    for it in sorted(itens, key=lambda i: i["chave"]):
        entrada = {
            "x": it["x"], "y": it["y"],
            "w": it["img"].width, "h": it["img"].height,
            "anchor": it["ancora"],
            "sourceSize": it["sourceSize"], "trim": it["trim"],
        }
        if it["baiaOffset"]:
            entrada["baiaOffset"] = it["baiaOffset"]
        sprites_json[it["chave"]] = entrada

    dados = {
        "meta": {
            "image": "atlas.png",
            "webp": "atlas.webp",
            "size": list(atlas.size),
            "scale": 1,
            "license": "MIT — arte original do projeto ToHub (ver LEIA-ME.md)",
            "projection": {
                "tile": [58, 26],
                "descricao": "dimétrica: u=SE (+58,+26), v=SW (-58,+26), "
                             "z=altura em px; tampo da mesa z=42, assento z=30, "
                             "personagem em pé ~110px",
            },
            "uso": "drawImage(atlas, s.x, s.y, s.w, s.h, "
                   "px - s.anchor[0]*escala, py - s.anchor[1]*escala, "
                   "s.w*escala, s.h*escala) com imageSmoothing desligado "
                   "(nearest); escala inteira sempre que possível",
        },
        "baia": {
            "canvas": [360, 300],
            "ordem": ["piso", "divisoria-esq", "divisoria-dir", "mesa",
                      "monitores", "teclado", "planta",
                      "<agentes/ID/sentado>", "<agentes/ID/cadeira-costas>"],
            "sentadoOffset": [98, 84],
            "nota": "móveis e cadeiras têm âncora na origem da baia: desenhar "
                    "todos no mesmo ponto (px,py) monta a baia; o sentado vai "
                    "em (px+98, py+84) — ver baiaOffset de cada sprite. "
                    "Cadeira vazia: cadeira-frente (ou a do agente) no lugar "
                    "da de costas, sem o personagem.",
        },
        "sprites": sprites_json,
        "agentes": agentes_meta,
        "extras": sorted(k for k in sprites_json if k.startswith("extras/")),
    }
    with open(os.path.join(AQUI, "atlas.json"), "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=1)
        f.write("\n")

    for caminho in (caminho_png, caminho_webp,
                    os.path.join(AQUI, "atlas.json")):
        print(os.path.basename(caminho), atlas.size if "atlas." in caminho
              and not caminho.endswith("json") else "",
              os.path.getsize(caminho), "bytes")
    print(len(itens), "sprites no atlas")


if __name__ == "__main__":
    main()
