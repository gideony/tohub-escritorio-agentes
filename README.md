# Escritório dos Agentes

Um escritório pixel-art isométrico de **andar aberto único** para acompanhar
uma equipe de agentes de desenvolvimento. O piso é um losango 2:1 sobre um
fundo escuro, com paredes só atrás, cubículos de divisórias baixas
verde-água, corredor central azul-acinzentado em diagonal, sala de
coordenação à esquerda (tapete azul e mesa grande), whiteboard/reunião no
fundo direito e canto café. Personagens adultos pequenos, plaquinhas pretas
de nome + status colorido, caixa de diálogo estilo jogo no canto superior
esquerdo e painel de controle no canto inferior direito.

A arte é 100% original, desenhada em código (SVG). Sem dependências e sem
build: é só HTML, CSS e JavaScript.

## Onde cada status fica

Cada agente tem a própria mesa (14 postos); o status define onde ele fica:

- **Trabalhando** — sentado digitando na própria mesa (o Orquestrador, na
  mesa de coordenação).
- **Aguardando revisão** — em pé junto ao whiteboard, um deles apresentando.
- **Bloqueado** — em pé diante da mesa de coordenação ou perto da reunião,
  com plaquinha vermelha de cantos pulsantes.
- **Concluído / Livre** — no canto café, com xícara, no sofá ou na mesinha.

Ao mudar de status, o agente caminha pelo corredor até o novo lugar em ritmo
natural (cerca de 240 px/s), desviando de mesas, divisórias e móveis — sem
pular e sem teleportar (com `prefers-reduced-motion`, a chegada é direta).

## Como rodar localmente

Sirva a pasta com qualquer servidor estático (o `agents.json` é carregado via
`fetch`, então abrir o `index.html` direto do disco não funciona):

```bash
python3 -m http.server 8000
# ou
npx serve .
```

Depois abra `http://localhost:8000` no navegador. Funciona no computador e no
celular — no celular o andar inteiro abre enquadrado, sem cortar as laterais.
Arraste o fundo para mover o mapa (mouse ou dedo), amplie com a roda do mouse
centrada no cursor, pinça de dois dedos ou botões +/−, e reenquadre com o
botão ⌖.

## Como usar

- **Clique num personagem ou na plaquinha** para abrir a caixa de diálogo com
  papel, status e tarefa; ali dá para mudar o status ou despachar uma tarefa.
- **Despachar** (painel de controle) manda uma tarefa para qualquer agente:
  ele caminha até a própria mesa como "trabalhando".
- **Equipe** lista os 14 agentes com status e tarefa.
- **Movimento** mostra o registro local das mudanças.
- **Liberar mesas** deixa todo mundo livre no café.
- O **painel de controle** mostra os contadores reais por status e o estado
  do andar (Operativo, Atenção ou Bloqueio).

Nada é simulado automaticamente: os estados só mudam quando você muda. As
alterações ficam salvas no `localStorage` do navegador; a engrenagem na caixa
de diálogo restaura os dados do `agents.json`.

## Editando os agentes

Os agentes, status e tarefas iniciais ficam em [`agents.json`](agents.json):

```json
{
  "id": "front-end",
  "name": "Front-end",
  "role": "Telas e componentes",
  "color": "#b07a4e",
  "skin": "#f1c27d",
  "hair": "#6b4423",
  "hairStyle": "curly",
  "status": "trabalhando",
  "task": "Montando os componentes da tela"
}
```

- `status`: `livre`, `trabalhando`, `aguardando`, `bloqueado` ou `concluido`
  (define o lugar, a pose e a plaquinha do personagem).
- `hairStyle`: `curly`, `long`, `short`, `spiky`, `bun` ou `cap`.
- `color` é a cor de acento (detalhes como gravata e crachá), `skin` a da pele
  e `hair` a do cabelo; a roupa de cada papel tem paleta dessaturada própria
  no `app.js`.

## Estrutura

| Arquivo | O que é |
| --- | --- |
| `index.html` | HUD de jogo (diálogo, painel de controle, zoom) |
| `styles.css` | Tema escuro, plaquinhas, animações e responsivo |
| `app.js` | Cena isométrica SVG, circulação pelo corredor e interações |
| `agents.json` | Agentes, status e tarefas iniciais |

Para pré-visualizar a lotação máxima, abra com `?cenario=trabalhando`,
`?cenario=aguardando`, `?cenario=bloqueado` ou `?cenario=cafe`.

## Nota

Esta é a versão standalone e de código aberto. A versão viva usada no dia a
dia roda dentro do Muse, ligada aos estados reais dos agentes; aqui os dados
são locais e editáveis, sem nenhuma informação privada.

## Licença

[MIT](LICENSE)
