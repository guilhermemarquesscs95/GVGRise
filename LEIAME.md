# QG We Sink

Painel da aliança We Sink: cura da GVG, análise de batalhas e cadastro da aliança.

## Como atualizar (GitHub -> Cloudflare publica sozinho)
Suba `worker.js` e a pasta `public` inteira para o repositório (Add file > Upload files > Commit changes).
O Cloudflare publica a versão nova no mesmo link em cerca de 1 minuto.

## Senhas (recomendado trocar por Secrets)
Cloudflare: Workers > gvg-alerta-cura > Settings > Variables and Secrets > Add (tipo Secret):
`GVG_PASSWORD` (senha do grupo), `ADMIN_USER`, `ADMIN_PASSWORD`.
Sem os Secrets valem os padrões do worker.js (grupo: Kahineterno123@ · admin: tiopatinhas / admin123).

## Abas
- **Cura**: marcador de pontos de cura e de mortes dos inimigos, com o rosto dos personagens.
- **Análise**: vitórias/derrotas por mapa, aliança, personagem, composição e jogador (lançamento só pelo admin).
- **Aliança**: membros com funções (Tank, DPS Melee, DPS Ranged, Bruiser, Support, Reserva) e cargos.
  O admin adiciona membros, marca as funções, troca o cargo e cria/renomeia/reordena/apaga cargos.

## Contas, senha pessoal e permissões

- Cada membro cadastrado na aba Aliança é uma conta. No primeiro acesso ele escolhe o nick na lista, entra com a senha padrão do grupo (`GVG_PASSWORD`) e é obrigado a criar uma senha pessoal (8+ caracteres). Depois disso a senha padrão não vale mais para ele.
- O admin (aba "Usuários e Permissões") escolhe o que cada membro pode fazer: Usar o Controle de Cura, Gerenciar Equipes, Gerenciar Aliança, Lançar batalhas. Há atalhos Líder, Oficial e Oldsinker. Todos veem todas as abas.
- "Resetar senha" apaga a senha pessoal; no próximo acesso a pessoa volta ao primeiro acesso.
- Tudo é conferido no servidor, não só escondido na tela.

## Perfil de cada membro

- Ao logar pela primeira vez, a pessoa define as próprias funções (Tank, DPS Melee, DPS Ranged, Bruiser, Support) e pode colocar uma foto. Em "Meu perfil" ela muda isso, e a própria senha, quando quiser. Cada um edita só o seu.
- As senhas ficam guardadas só como hash: ninguém consegue ver a senha de ninguém. O admin pode **definir uma nova senha** (com botão "Gerar") ou **resetar** na aba Usuários e Permissões.

## Batalhas entre outras alianças

- Em "Lançar batalha" há a chave **We Sink × aliança / Outras alianças**. No modo "Outras alianças" você informa a aliança A, a aliança B, quem venceu e a composição de cada lado.
- Esses confrontos NÃO entram nos números da We Sink (KPIs, mapas, alianças enfrentadas, jogadores, Rivais e Nossos). Eles alimentam: Personagens · **Todos** (une We Sink, rivais e outras alianças), Composições · de todos, **Alianças · visão geral** (jogos, % e composição que cada uma mais repete), "O que as outras alianças usam em cada mapa" e o histórico.

## Posição primária/secundária, personagens preferidos e aba Personagens

- Em "Meu perfil" cada membro escolhe **uma posição primária** (a que mais domina), as **secundárias** e até **5 personagens preferidos**. Reserva continua sendo etiqueta da liderança.
- Em Aliança, clicar no nome de alguém abre o perfil dele: primária, secundárias e preferidos. A liderança com permissão de Aliança também pode mudar a primária pela lista ao lado do membro, mas não altera os personagens preferidos de ninguém.
- A aba **Personagens** mostra a galeria (com busca). Ao clicar: desempenho (geral, com a We Sink e contra a We Sink, calculado das batalhas lançadas), quem da aliança o tem entre os preferidos e um espaço reservado para winrate detalhado, counters e notas.

## Aba PvP (1x1, 2x2, 3x3)
Qualquer membro lança matches de PvP (modalidade, casual ou ranked, vitória/derrota, seu time e o adversário, só personagens, sem identificar jogadores). No ranked dá para informar até 4 banimentos (opcional). A aba mostra aproveitamento por modalidade, personagens (nossos/rivais/todos), confrontos com vantagem, consulta de counters, duplas e trios, banimentos, histórico com filtros e CSV. Cada um edita/apaga só os seus; admin e quem tem "batalhas" editam todos.

## Ajustes da semana
- **Confirmação das equipes** vale só na semana do GVG: zera sozinha toda segunda-feira 00:00 (Brasília). Membros e mapas continuam, só volta a "Em montagem".
- **Inimigo morto** fica 30 s no marcador (a cura continua 60 s).
- **Análise**: nick opcional de cada rival ao lançar batalha; filtro por jogador (nosso ou adversário) e card "Jogadores adversários".
- **Perfil**: abaixo de cada personagem preferido (e dos mais usados), barra de vitórias/derrotas nos GVGs.
- **Personagens**: filtro por membro mostra todos os bonecos que ele joga e as taxas.
- **PvP**: match espelhado (mesmos personagens dos dois lados) fica no histórico mas não conta nas taxas.
- **PvP ranked**: banimentos separados em "nossos" e "do rival" (até 4 de cada lado, sem mínimo).
- **Personagens**: o perfil do personagem mostra "Fraco contra" e "Forte contra" com % de vitória/derrota e nº de jogos (GVG, PvP ou os dois).

## Aba PVE
Qualquer membro monta PT ("PTs disponíveis") ou entra em "Procurando PT". Conteúdos: Raid Enies Lobby (Normal/Elite/Hard), Raid Enel (Elite/Hard), Boss Rush (2 jogadores, 2 personagens cada), Boss Semanal (Madera, Deathstalker, Sanshoo, Barbarossa, Hassan), Jaya (Van Augur, Jesus Burgess) e Bosses Novos (Yokozuna, Humandrill, Duval). Enies e Enel têm modo RECORD no Hard. Nos bosses a PT pode ser de 4 ou 6 e o dono marca quais bosses já foram feitos. O dono convida quem está procurando PT; o convidado aceita escolhendo vaga e personagens. Todo o PVE (raids, Boss Rush e bosses) reseta toda sexta 00:00 (Brasília): PT "fixa" continua com os mesmos membros e os bosses feitos zerados; PT não fixa acaba. Disponibilidade: cada PT e cada pedido tem horários (até 7 blocos de dias da semana + faixa de horas, horário de Brasília), com atalhos Seg–Sex / Fim de semana / Todos os dias; o filtro "Qualquer dia" mostra só quem joga naquele dia e aparece a etiqueta HORÁRIO COMBINA quando um pedido seu e uma PT se cruzam. Pedidos e convites somem após 24 h sem atualização (máx. 3 PTs e 5 pedidos por pessoa).

## Contador de acessos (admin)
Na aba Usuários e Permissões o admin vê "Acessos dos players": por semana (segunda a domingo, Brasília) mostra players ativos, entradas, abas abertas, as abas mais acessadas, a evolução semanal (12 semanas guardadas), quem acessou (dias, entradas, abas) e quem não acessou. O acesso do admin não conta.

## Top 3 do PvP
No topo da aba PvP: os 3 melhores personagens do filtro atual (dois lados somados), ordenados pela nota de confiança de Wilson, com mínimo de 3 partidas. Partidas espelhadas ficam de fora.

## Automação do marcador e captura de dados
- **Time e mapa automáticos:** ao confirmar a equipe (aba Equipes), o servidor já coloca o mapa dela no marcador e quem está na escala entra sozinho na própria equipe ao logar (ou na hora, se já estiver online). Reconfirmar com o mesmo mapa não derruba um mapa escolhido depois.
- **Nossa equipe no marcador:** seis bolinhas com os nicks da escala; toque para escolher/trocar o personagem de cada um.
- **Captura de dados:** "Iniciar captura de dados" liga um registro compartilhado pela equipe. Enquanto está ligado, toda troca de personagem (nossa ou do rival) fica registrada. "Finalizar" (quem tem a permissão Lançar batalhas) abre o popup com adversário e resultado e lança a luta na Análise com mapa, equipe, jogadores e a composição do início da luta; as trocas ficam na batalha ("Trocas na luta"). A equipe continua com o mesmo mapa para a próxima luta.
- **Análise:** o botão "Importar equipe" no lançamento de batalha puxa os jogadores confirmados (e os personagens do marcador).

## Modo flutuante do PvP
Na aba PvP, o botão "Modo flutuante" abre uma janela pequena por cima do jogo (Chrome/Edge 116+ no computador): escolha modalidade e ranked, os personagens dos dois times (tocar num slot vazio preenche em sequência) e toque em Vitória ou Derrota, que já salva o match. Mantém o seu time para a próxima partida (opção "Manter meu time"), tem bans no ranked e botão Desfazer para o último lançamento. O navegador só permite uma janela flutuante por vez: abrir a do PvP fecha a da Cura e vice-versa.

## Reset dos personagens do Controle de Cura
Os personagens marcados no marcador (rivais e a nossa equipe) voltam a ficar vazios, só com os botões normais, (1) depois que uma luta nova da equipe, no mapa que está no marcador, é lançada na Análise (inclusive pelo "Finalizar" da captura) e (2) na virada de domingo para segunda, 00:00 de Brasília, para todas as equipes (também zera capturas em andamento). O mapa, a escala e os tempos de morte não mudam. Editar uma luta antiga não zera nada.

## Ocultar inimigos no flutuante da Cura
No cabeçalho da janela flutuante do Controle de Cura há o botão "Ocultar inimigos" / "Mostrar inimigos". Ele esconde só na janela flutuante as bolinhas de morte dos inimigos (e o lápis de escolher personagens); os relógios de cura continuam. A escolha fica guardada no navegador de cada pessoa, e a página principal continua mostrando tudo.

## Nomes dos pontos de cura (só para quem tem a permissão)
Nova permissão "Renomear pontos de cura" (`pontos`), incluída no preset Líder. Quem a tem (e o admin) vê o botão "Nomes dos pontos de cura" no topo do Controle de Cura; o admin também tem o card na aba Usuários e Permissões. O editor lista os pontos de todos os mapas; nome em branco volta ao padrão (até 24 letras). O nome novo vale na hora para todos, nos cartões e na janela flutuante. Quem já era Líder antes precisa ter o preset Líder aplicado de novo (ou a permissão marcada) para ganhar o botão.

## Tags de personagens
- O **admin** cria, renomeia (nome + cor) e exclui as tags em Personagens → "Gerenciar tags" (até 40 tags, nome de até 20 letras, sem repetir). Assim todo mundo usa o mesmo padrão (ex.: Segurar ponto, Dominar, Matar tank).
- Quem tem a permissão **"Marcar tags nos personagens"** (`tags`, já incluída no preset Líder) e o admin aplicam as tags: dentro do personagem (clicar na tag liga/desliga) ou pelo "Marcar vários personagens…" (escolhe a tag e clica nos personagens).
- Todos veem as tags e filtram a galeria clicando nos chips (o personagem precisa ter todas as tags marcadas). Cada personagem mostra bolinhas coloridas das suas tags.
- Excluir uma tag a remove de todos os personagens. Dados em `data.charTags = {tags:[{id,name,color}], map:{personagem:[idsDeTag]}}`; mensagens `tag_save`, `tag_del`, `char_tags_set`.

## App no celular e notificações (push)
- O QG agora é um **app instalável (PWA)**: `manifest.webmanifest`, ícones e `sw.js`. Quem preferir continua usando pelo navegador normalmente.
- Botão **🔔 Avisos** (para qualquer membro logado) mostra como instalar (Android: menu ⋮ → Instalar app; iPhone: Safari → Compartilhar → Adicionar à Tela de Início) e liga/desliga as notificações **neste aparelho**. Cada membro escolhe o que quer receber: *Minha equipe foi confirmada*, *GVG em 30 minutos* (domingo 19:30, horário de Brasília) e *Avisos da liderança*. Cada conta aceita até 5 aparelhos; trocar de conta no mesmo celular move o aparelho para a conta nova.
- Avisos automáticos: ao confirmar uma equipe (ou trocar o mapa de uma equipe já confirmada) só os escalados (titulares e reservas) recebem; lembrete semanal do GVG para todos os inscritos.
- Aviso manual: nova permissão **"Enviar avisos (push)"** (`avisos`, incluída no preset Líder) e o admin. Dá para mandar para toda a aliança ou só para uma equipe.
- iPhone: o push só funciona com iOS 16.4+ e com o app instalado pela Tela de Início.
- Técnico: `push.js` faz o Web Push direto no Worker (chaves VAPID geradas e guardadas no Durable Object na primeira vez, criptografia RFC 8291, assinatura RFC 8292). Só aceita endereços dos serviços de push dos navegadores (Google, Mozilla, Apple, Microsoft). Aparelhos que o serviço responde 404/410 são apagados sozinhos. O lembrete do GVG usa um alarm do Durable Object. Não precisa configurar nenhuma chave nem variável no Cloudflare.
- Também corrigido: no celular a barra de abas alargava a página inteira (agora rola dentro dela).

## Sugestão inteligente de equipes
- Na aba **Equipes** (para quem tem a permissão de Equipes e o admin) há dois botões: **✨ Sugerir equipes** e **🤝 Duplas e regras**.
- **Duplas e regras** (guardadas em `data.pairRules`, mensagem `pair_rules_set`): *só joga com* (a pessoa só entra se o parceiro estiver na mesma equipe; o parceiro pode jogar sem ela, e a regra aceita cadeias), *prefere jogar com* e *não deve ficar com*.
- **Sugerir equipes** monta as 4 equipes (1 Tank, 1 Support, 1 Ranged, 3 Melee/Bruiser + 2 reservas) com o motivo de cada escolha, mostra quem ficou de fora e avisa se falta função ou se há poucos relatórios. Cada equipe tem um botão **Aplicar** (ou "Aplicar todas"); aplicar substitui a escala da equipe, tira a confirmação e mantém mapa e capitão (se continuar na equipe). Depois dá para ajustar à mão.
- Como decide (tudo no navegador, em `suggest-engine.js`, sem aleatoriedade: os mesmos dados dão sempre a mesma sugestão):
  - **Resultados** de cada jogador nos relatórios de GVG com nick (só lutas da We Sink), com **peso maior nas lutas recentes** (meia-vida de 60 dias) e puxados para a média quando há poucas lutas.
  - **Mapa**: usa o mapa definido de cada equipe; o desempenho do jogador naquele mapa pesa mais que o geral. Mostra também os melhores mapas do grupo montado.
  - **Duplas**: como o par se saiu junto comparado ao esperado de cada um, mais as regras da liderança.
  - **Função**: respeita as vagas; a posição primária ganha um pequeno bônus. Membros só "Reserva" só entram nas vagas de reserva.
  - **Equilibrar a força das equipes** (ligado por padrão, dá para desligar): evita empilhar todos os bons numa equipe só, sem separar duplas que rendem juntas.
- Quanto mais relatórios com nicks (importar equipe + captura), mais ela acerta. Com poucos dados ela se apoia nas funções e nas regras.

## Nomes dos jogadores em "Outras alianças"
- Ao lançar uma batalha de **Outras alianças**, cada lado (aliança A e B) agora tem um campo de **nome do jogador** ao lado do personagem (opcional). Se digitar o nome, precisa escolher o personagem.
- Os nomes ficam em campos próprios (`our[].n` para a aliança A e `enemyN` para a B) e **não entram** nas estatísticas dos membros da We Sink nem nas listas de rivais. Aparecem no histórico ("Aliança X: nomes") e no CSV exportado, e viram sugestão de preenchimento nos próximos lançamentos.

## Fase do torneio (fase 1, 2… quartas, semi, final)
- Cada batalha pode ter **Fase** (1 a 8) e uma **etapa decisiva** (Oitavas, Quartas, Semi, Final), no formulário de lançamento e no popup de "Finalizar captura".
- É semi-automático: ao escolher o **mapa e a data**, o formulário já vem com a fase mais avançada lançada naquele mesmo dia e mapa (cada mapa tem a sua chave do torneio). O botão **Próxima fase ▶** avança e limpa a etapa; para marcar a final (ou semi etc.) é um toque. Se você mexer na fase, ela não é mais sobrescrita ao trocar o mapa. O sistema não adivinha qual é a final, porque isso depende do tamanho do torneio.
- Na Análise: filtro **Todas as fases / Decisivas / Fase N / Oitavas / Quartas / Semi / Final**, quadro **Por fase do torneio** (V-D e % da We Sink) e a fase aparece no histórico.
- Na sugestão de equipes, lutas decisivas pesam mais (quartas 1,25×, semi 1,5×, final 2×).

## Jogadores adversários (nicks e análise)
- Todo nick lançado uma vez (em lutas contra a We Sink ou em "Outras alianças") fica pré-cadastrado: aparece nas sugestões do formulário, sem duplicar maiúsculas (Rix/rix/RIX = um jogador).
- Ao escolher um nick conhecido, o formulário completa a grafia, o personagem que ele mais usa e a aliança dele (se estiver vazia).
- Aba Análise → card "Jogadores adversários": busca, jogos, V-D, %, resultado contra nós e personagem mais usado.
- Clique no jogador para abrir o perfil: personagens e mapas que mais joga, alianças, últimas lutas e botão "Filtrar Análise por este jogador".
- Ao digitar/escolher uma aliança já lançada antes (contra nós ou em "Outras alianças"), o formulário traz os nicks e os personagens da luta mais recente dela, e você só ajusta o que mudou. Só preenche se aquele lado ainda estiver vazio e não mexe ao editar uma batalha salva.

## Estudo da aliança (aba Análise)
- Escolha uma aliança (e, se quiser, o mapa) nos filtros da Análise: aparece o card "🎯 Estudo".
- **O que ela mais joga:** composições mais usadas (com o placar dela) e os personagens mais frequentes. Se o mapa tiver menos de 2 lutas dela, usa o histórico geral.
- **Composições nossas com mais chance:** as nossas composições já usadas, ordenadas pela chance estimada contra ela, com quem jogou na última vez.
- **Personagens que mais ganham contra ela:** só aparecem os que têm vantagem comprovada (mínimo 2 lutas), com os jogadores nossos que mais vencem com eles.
- Como calcula (`scout-engine.js`): placar de cada personagem contra os que a aliança usa (nossas lutas e de outras alianças), histórico das composições contra ela e desempenho dos jogadores nos personagens; amostras pequenas puxam para 50% e lutas recentes pesam mais. A confiança (baixa/média/alta) vem da quantidade de lutas dela lançadas.
