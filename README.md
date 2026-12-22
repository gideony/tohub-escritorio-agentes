# Escritório dos Agentes

Um escritório isométrico em pixel art para acompanhar uma equipe de agentes de
desenvolvimento. Cada agente fica na sala do seu status, com personagem próprio,
balão de estado e tarefa visível ao clicar.

- **Desenvolvimento** (azul) — agentes trabalhando, digitando nas mesas
- **Revisão / QA** (lilás) — agentes aguardando revisão, segurando o papel
- **Reunião** (madeira) — agentes bloqueados, com alerta vermelho
- **Café** (terracota) — agentes livres tomando café e concluídos comemorando

A arte é 100% original, desenhada em código (SVG). Sem dependências e sem build:
é só HTML, CSS e JavaScript.

## Abrir no navegador

**https://gideony.github.io/tohub-escritorio-agentes/**

## Como rodar localmente

Sirva a pasta com qualquer servidor estático (o `agents.json` é carregado via
`fetch`, então abrir o `index.html` direto do disco não funciona):

```bash
python3 -m http.server 8000
# ou
npx serve .
```

Depois abra `http://localhost:8000` no navegador. Funciona no computador e no
celular: arraste o fundo para mover o mapa (mouse ou dedo), amplie com a roda
do mouse centrada no cursor, pinça de dois dedos ou botões +/−, e reenquadre
com o botão ⌖. Ao mudar de status, o agente caminha pelo piso até a nova sala,
passando pela porta central — sem pular e sem teleportar.

## Como usar

- **Clique num personagem** para ver papel, status e tarefa, mudar o status ou
  despachar uma tarefa para ele.
- **Despachar** (barra inferior) manda uma tarefa para qualquer agente: ele vai
  para o Desenvolvimento como "trabalhando".
- **Equipe** lista os 14 agentes com status e tarefa.
- **Movimento** mostra o registro local das mudanças.
- **Liberar mesas** deixa todo mundo livre no Café.

Nada é simulado automaticamente: os estados só mudam quando você muda. As
alterações ficam salvas no `localStorage` do navegador; a engrenagem de
configurações restaura os dados do `agents.json`.

## Editando os agentes

Os agentes, status e tarefas iniciais ficam em [`agents.json`](agents.json):

```json
{
  "id": "front-end",
  "name": "Front-end",
  "role": "Telas e componentes",
  "color": "#fb923c",
  "skin": "#f1c27d",
  "hair": "#b45309",
  "hairStyle": "curly",
  "status": "trabalhando",
  "task": "Montando os componentes da tela"
}
```

- `status`: `livre`, `trabalhando`, `aguardando`, `bloqueado` ou `concluido`
  (define a sala, a pose e o balão do personagem).
- `hairStyle`: `curly`, `long`, `short`, `spiky`, `bun` ou `cap`.
- `color`, `skin` e `hair` são cores hexadecimais da roupa, da pele e do cabelo.

## Estrutura

| Arquivo | O que é |
| --- | --- |
| `index.html` | HUD de jogo (topo e barra inferior) e painéis |
| `styles.css` | Tema azul-marinho, animações e responsivo |
| `app.js` | Cena SVG (salas, móveis, personagens) e interações |
| `agents.json` | Agentes, status e tarefas iniciais |

## Nota

Esta é a versão standalone e de código aberto. A versão viva usada no dia a dia
roda dentro do Muse, ligada aos estados reais dos agentes; aqui os dados são
locais e editáveis, sem nenhuma informação privada.

## Licença

[MIT](LICENSE)

Para pré-visualizar a lotação máxima de uma sala, abra com
`?cenario=trabalhando`, `?cenario=aguardando`, `?cenario=bloqueado` ou
`?cenario=cafe`: os 14 agentes vão para aquela sala em pontos fixos sobre o piso.
