# Escritório dos Agentes

Um escritório pixel-art isométrico de **andar aberto único** para acompanhar
uma equipe de agentes de desenvolvimento. O piso é um losango 2:1 sobre um
fundo escuro esverdeado, com paredes só atrás, baias grandes de divisórias
baixas (personagens e baias em escala ampliada), corredor central em
diagonal, sala de coordenação à esquerda (tapete azul e mesa grande),
whiteboard/reunião no fundo direito e canto café. A composição da interface
segue o padrão de escritórios pixel-art de referência: **contadores no
topo, salas e agentes à esquerda, feed de atividade embaixo** e detalhes do
agente numa gaveta à direita. Plaquinhas de nome + status colorido
acompanham cada personagem.

A arte é feita de **sprites PNG originais** (baias com piso, divisórias,
mesa, monitores, teclado, planta e cadeira; personagem em proporção humana
sentado, em pé e andando nas quatro direções isométricas — NE, NO, SE e SO).
Os sprites foram desenhados pixel a pixel por código gerador do próprio
projeto: nenhum PNG de terceiros foi copiado, traçado ou usado como base.
Sem dependências e sem build: é só HTML, CSS, JavaScript e os PNGs em
`assets/`, exibidos com `image-rendering: pixelated` (nearest-neighbor,
nunca suavizados).

## Onde cada status fica

Cada agente tem a própria mesa (14 postos); o status define onde ele fica:

- **Trabalhando** — sentado digitando na própria mesa (o Orquestrador, na
  mesa de coordenação).
- **Aguardando revisão** — em pé junto ao whiteboard, um deles apresentando.
- **Bloqueado** — em pé em alerta na própria baia, com plaquinha vermelha
  de cantos pulsantes.
- **Concluído / Livre** — no canto café, com xícara, no sofá ou na mesinha.

Ao mudar de status, o agente caminha pelo corredor até o novo lugar em ritmo
natural (cerca de 305 px/s do mundo), com o ciclo de andar do sprite na direção
certa, desviando de mesas, divisórias e móveis — sem pular e sem teleportar
(com `prefers-reduced-motion`, a chegada é direta).

## Como rodar localmente

Sirva a pasta com qualquer servidor estático (o `agents.json` e os sprites
são carregados via `fetch`/URL relativa, então abrir o `index.html` direto
do disco não funciona):

```bash
python3 -m http.server 8000
# ou
npx serve .
```

Depois abra `http://localhost:8000` no navegador. Funciona no computador e
no celular — no celular o enquadramento inicial foca o conteúdo (personagens
legíveis, sem faixas vazias enormes) e a lista de salas vira uma gaveta pelo
botão ☰. Arraste o fundo para mover o mapa (mouse ou dedo), amplie com a
roda do mouse centrada no cursor, pinça de dois dedos ou botões +/−, e
reenquadre com o botão ⌖.

## Como usar

- **Clique num personagem, na plaquinha ou no nome na lista de salas** para
  abrir os detalhes com papel, status e tarefa; ali dá para mudar o status
  ou despachar uma tarefa.
- **Despachar** (barra superior) manda uma tarefa para qualquer agente: ele
  caminha até a própria mesa como "trabalhando".
- **Salas e agentes** (esquerda) agrupa a equipe por onde cada um está
  agora — Coordenação, Cubículos, Reunião · Whiteboard e Café — com busca.
- **Atividade** (embaixo) mostra os registros recentes; **Movimento** abre
  o histórico completo.
- **Liberar mesas** deixa todo mundo livre no café.
- Os **contadores no topo** mostram agentes por status e o estado do andar
  (Operativo, Atenção ou Bloqueio).

Nada é simulado automaticamente: os estados só mudam quando você muda. As
alterações ficam salvas no `localStorage` do navegador; a engrenagem na
caixa de diálogo restaura os dados do `agents.json`. Não há backend, conta,
telemetria nem chamada de rede para fora da própria pasta: os dados são
locais e editáveis, sem nenhuma informação privada.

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

- `id`: identificador único, em minúsculas com hífens (não repita ids).
- `name` / `role` / `task`: textos exibidos na plaquinha, no diálogo e na
  lista da equipe. São dados de exemplo — troque pelos seus, sem colocar
  dados pessoais ou de clientes num repositório público.
- `status`: `livre`, `trabalhando`, `aguardando`, `bloqueado` ou
  `concluido` (define o lugar, a pose e a plaquinha do personagem).
- `hairStyle`: `curly`, `long`, `short`, `spiky`, `bun` ou `cap`.
- `color` é a cor de acento do agente, `skin` a da pele e `hair` a do
  cabelo, em hexadecimal `#rrggbb`; elas orientam a variação de cores do
  sprite de cada agente.

Depois de editar, recarregue a página. Se o navegador já tiver alterações
salvas no `localStorage`, use a engrenagem na caixa de diálogo para
restaurar os dados do `agents.json` (status e tarefas salvos têm prioridade
sobre o arquivo até serem restaurados).

## Estrutura

| Arquivo | O que é |
| --- | --- |
| `index.html` | Layout (contadores no topo, salas à esquerda, atividade embaixo) |
| `styles.css` | Tema escuro, plaquinhas, animações e responsivo |
| `app.js` | Cena isométrica, circulação pelo corredor e interações |
| `agents.json` | Agentes, status e tarefas iniciais |
| `assets/` | Atlas de sprites originais (`atlas-data.js` embutido em base64 + `atlas.json`), gerador e nota de licença da arte |
| `LICENSE` | Licença MIT do código e da arte |

Para pré-visualizar a lotação máxima, abra com `?cenario=trabalhando`,
`?cenario=aguardando`, `?cenario=bloqueado` ou `?cenario=cafe`.

## Licença

[MIT](LICENSE) — vale para o código **e para a arte**: os sprites são
originais do projeto e podem ser usados, copiados, modificados e
distribuídos livremente, mantendo o aviso de copyright. Os detalhes de
origem e uso dos sprites estão na nota de licença que acompanha a pasta
`assets/`.
