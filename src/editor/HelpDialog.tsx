import { useState, type ReactNode } from 'react';
import type { BlockType, Model } from '../model/types';
import { MODE_SHORT } from '../model/types';
import { EVENT_FUNCTIONS, STATE_FUNCTIONS } from '../model/expr';
import { DEMO_MODELS } from '../model/examples/demos';
import { BLOCK_CATALOG, PALETTE_ORDER } from './blockCatalog';
import { MATH_SNIPPETS, RANDOM_SNIPPETS } from './ExprHelper';
import { fnDisplayName } from '../model/expr';
import { tr } from '../i18n';

/** Explicação detalhada de cada bloco. Blocos sem entrada aqui mostram a descrição do catálogo. */
const BLOCK_HELP_PT: Partial<Record<BlockType, ReactNode>> = {
  create: <>Faz entrar entidades no modelo. Define-se o <b>tipo de entidade</b>, o <b>intervalo entre chegadas</b> (constante ou distribuição), o instante da primeira chegada e, opcionalmente, o tamanho do lote e o número máximo de chegadas. Cada entidade guarda o instante em que foi criada no atributo <code>createTime</code>.</>,
  process: <>O bloco mais usado: a entidade <b>ocupa</b> unidades de um recurso (esperando na fila do bloco se não houver livres), <b>espera</b> o tempo de serviço e <b>liberta</b> o recurso. A ação pode ser só ocupar e esperar, só esperar e libertar, ou só esperar. A fila chama-se sempre <code>Fila_</code> + nome do bloco e pode ser ordenada por FIFO, LIFO ou por um atributo (prioridade).</>,
  seize: <>Ocupa unidades de um recurso e segue logo. Se não houver unidades livres, a entidade espera na fila do bloco. Use com <b>Libertar recurso</b> quando a entidade tem de manter o recurso durante vários passos (por exemplo, um empregado que acompanha o cliente).</>,
  release: <>Devolve unidades de um recurso ocupado antes. Ao libertar, o motor serve de imediato a próxima entidade em espera nas filas desse recurso.</>,
  delay: <>Atraso sem recurso: a entidade fica parada durante o tempo indicado (constante, distribuição ou expressão). Não há fila, várias entidades podem estar a esperar ao mesmo tempo.</>,
  assign: <>Dá um novo valor a <b>variáveis globais</b> (partilhadas por todo o modelo) ou a <b>atributos</b> (próprios de cada entidade). O valor é uma expressão, por isso pode usar contas, funções de estado e números aleatórios. As atribuições são feitas pela ordem da lista.</>,
  decide: <>Escolhe o caminho da entidade. <b>Por probabilidade</b>: cada saída tem uma percentagem e a saída «Senão» fica com o resto. <b>Por condição</b>: as condições são testadas por ordem e a entidade segue pela primeira verdadeira; se nenhuma for, segue por «Senão». Exemplo de condição: <code>NEF(Fila_Atendimento) &gt;= 5</code>.</>,
  hold: <>Retém as entidades na fila do bloco. Tem três modos. <b>Esperar por condição</b>: a condição é testada de novo depois de cada acontecimento; quando é verdadeira, passa o número de entidades indicado (uma de cada vez, voltando a testar a condição entre cada uma). <b>Esperar por sinal</b>: cada entidade fica à espera do código de sinal indicado (uma expressão, por exemplo um atributo) até um bloco <b>Sinal</b> enviar esse código. <b>Tempo máximo de espera</b>: cada entidade tem o seu relógio e sai quando passar esse tempo desde a sua chegada; com N entidades a libertar, saem com ela as N − 1 primeiras da fila.</>,
  signal: <>Quando uma entidade passa, envia um sinal com o código indicado e segue logo. Os blocos <b>Reter</b> em modo sinal libertam as entidades que esperam por esse código: no máximo o limite indicado por cada Reter, ou todas se o limite ficar vazio. Útil para semáforos, partidas de transportes ou ordens de produção.</>,
  batch: <>Junta entidades em <b>lotes</b>: esperam na fila do bloco até haver o número indicado (ou, em modo <b>mesmo atributo</b>, até haver esse número com o mesmo valor do atributo). O lote segue como uma só entidade, a primeira da fila, que leva as outras. Num lote <b>temporário</b> o bloco <b>Separar</b> devolve as entidades originais; num lote <b>permanente</b> as outras saem do sistema nesse momento. Com a opção <b>Flexível</b>, o lote forma-se também com as entidades que estiverem à espera quando acontecer primeiro uma destas: uma <b>condição</b> fica verdadeira, chega um <b>sinal</b> de um bloco Sinal, ou passa o <b>tempo máximo de espera</b> desde que a primeira entidade do lote chegou. Útil para cargas, paletes ou viagens de transporte (ex.: o camião parte cheio ou ao fim de 30 min).</>,
  separate: <>Tem duas ações. <b>Desfazer o lote</b>: as entidades de um lote temporário voltam a seguir, cada uma com os seus atributos. <b>Duplicar</b>: cria cópias da entidade com os mesmos atributos; a original sai pela saída <b>Original</b> e as cópias pela saída <b>Cópias</b>. Útil para pedidos que se dividem em várias tarefas.</>,
  match: <>Tem 2 a 5 <b>entradas</b>, cada uma com a sua fila (<code>Fila_</code> + nome do bloco + <code>_1</code>, <code>_2</code>, …). A entidade espera na fila da entrada por onde chegou. Quando há uma entidade em <b>cada</b> fila, saem todas ao mesmo tempo, cada uma pela saída com o número da sua entrada. No <b>modo de sincronização</b> por atributo só saem juntas entidades com o mesmo valor do atributo escolhido (ex.: número da encomenda). Com <b>Juntar num grupo</b>, as entidades sincronizadas saem num grupo pela saída 1 (a da entrada 1 leva as outras): <b>temporário</b>, desfeito por um Separar, ou <b>permanente</b>, em que as outras saem do sistema. Útil para montagens ou para juntar um pedido com o seu documento.</>,
  record: <>Regista uma estatística de observação sempre que uma entidade passa. Tipos: <b>intervalo</b> (TNOW menos um instante guardado, por omissão <code>createTime</code>, ou seja, o tempo no sistema), <b>tempo entre passagens</b>, <b>contagem</b> e <b>expressão</b>. O relatório mostra a média aritmética, o desvio padrão, o mínimo, o máximo e o número de observações.</>,
  dispose: <>Saída do sistema: a entidade é eliminada e contam-se o tempo no sistema e as saídas por tipo de entidade.</>,
  evStart: <>Rotina executada uma só vez, no instante 0. Serve para planear o primeiro acontecimento de cada tipo de chegada (com uma <b>entidade nova</b>) e dar valores iniciais. Tem o seu separador, o primeiro.</>,
  evEvent: <>Início da rotina de um tipo de acontecimento (ex.: Chegada, Fim de serviço). O nome do bloco é o nome do acontecimento e o nome do separador. Cria-se com <b>＋ Acontecimento</b>; tocar de novo no separador ativo seleciona este bloco para mudar o nome. Apagar este bloco apaga a rotina toda.</>,
  evSchedule: <>Põe um acontecimento na <b>lista de acontecimentos futuros</b>, para o instante <code>TNOW + atraso</code>. O atraso é uma constante, uma distribuição ou uma expressão. O acontecimento leva uma entidade: a <b>atual</b> (a do acontecimento em curso), a <b>retirada</b> (a última retirada de um ficheiro nesta rotina) ou uma <b>nova</b>. Uma entidade nova só nasce quando o acontecimento ocorre, por isso o tempo no sistema conta a partir daí.</>,
  evInsert: <>Põe a entidade (atual ou retirada) num <b>ficheiro</b>, segundo a disciplina dele (FIFO, LIFO ou por atributo). Os ficheiros são as filas de espera e os <b>ficheiros de recursos</b>, que representam as unidades ocupadas de um recurso. Inserir num ficheiro de recursos cheio dá erro: antes, verifique a capacidade com um Decidir, ex.: <code>NEF(Recurso_Servidor) &lt; CapServidor</code>.</>,
  evRemove: <>Retira uma entidade de um ficheiro. <b>A primeira</b>: retira a primeira segundo a disciplina, que passa a ser a <b>entidade retirada</b> desta rotina; com o ficheiro vazio a simulação para com erro, por isso verifique antes com um Decidir do tipo <b>Fila</b>. <b>A entidade atual</b>: retira do ficheiro a entidade do acontecimento, útil para libertar o servidor num fim de serviço. O tempo que cada entidade esteve no ficheiro entra nas estatísticas.</>,
  evDispose: <>A entidade (atual ou retirada) sai do sistema: contam-se o tempo no sistema e as saídas. Ao contrário do Eliminar do Fluxo do Processo, a rotina continua no bloco seguinte. Torna visível o momento em que a entidade sai, que é o que conta para o tempo no sistema.</>,
  evEnd: <>Termina a rotina do acontecimento: o motor volta à lista de acontecimentos futuros e passa ao seguinte. Não tem saída. Cada caminho de uma rotina acaba num Terminar acontecimento; uma saída sem ligação é um erro de validação.</>,
};

const BLOCK_HELP_EN: Partial<Record<BlockType, ReactNode>> = {
  create: <>Brings entities into the model. You set the <b>entity type</b>, the <b>time between arrivals</b> (constant or distribution), the time of the first arrival and, optionally, the batch size and the maximum number of arrivals. Each entity stores its creation time in the <code>createTime</code> attribute.</>,
  process: <>The most used block: the entity <b>seizes</b> units of a resource (waiting in the block's queue if none are free), <b>delays</b> for the service time and <b>releases</b> the resource. The action can also be seize and delay, delay and release, or delay only. The queue is always called <code>Queue_</code> + block name (<code>Fila_</code> in models made in Portuguese) and can be ordered FIFO, LIFO or by an attribute (priority).</>,
  seize: <>Seizes units of a resource and moves straight on. If no units are free, the entity waits in the block's queue. Use it with <b>Release</b> when the entity must keep the resource over several steps (for example, an employee who accompanies the customer).</>,
  release: <>Gives back units of a resource seized earlier. On release, the engine immediately serves the next entity waiting in that resource's queues.</>,
  delay: <>Delay without a resource: the entity stays for the given time (constant, distribution or expression). There is no queue; several entities can be delayed at the same time.</>,
  assign: <>Gives a new value to <b>global variables</b> (shared by the whole model) or to <b>attributes</b> (each entity has its own). The value is an expression, so it can use arithmetic, state functions and random numbers. The assignments are done in list order.</>,
  decide: <>Chooses the entity's path. <b>By probability</b>: each exit has a percentage and the «Else» exit gets the rest. <b>By condition</b>: the conditions are tested in order and the entity takes the first true one; if none is true, it takes «Else». Example condition: <code>NQ(Queue_Service) &gt;= 5</code>.</>,
  hold: <>Holds entities in the block's queue. It has three modes. <b>Wait for condition</b>: the condition is tested again after every event; when it is true, the given number of entities pass (one at a time, testing the condition again between each). <b>Wait for signal</b>: each entity waits for the given signal code (an expression, for example an attribute) until a <b>Signal</b> block sends that code. <b>Max wait time</b>: each entity has its own clock and leaves when that time has passed since its arrival; with N entities to release, the first N − 1 in the queue leave with it.</>,
  signal: <>When an entity passes, it sends a signal with the given code and moves straight on. <b>Hold</b> blocks in signal mode release the entities waiting for that code: at most the given limit per Hold block, or all of them if the limit is empty. Useful for traffic lights, transport departures or production orders.</>,
  batch: <>Groups entities into <b>batches</b>: they wait in the block's queue until there are the given number (or, in <b>same attribute</b> mode, until there are that many with the same attribute value). The batch moves as a single entity, the first in the queue, which carries the others. In a <b>temporary</b> batch the <b>Separate</b> block gives back the original entities; in a <b>permanent</b> batch the others leave the system at that moment. With the <b>Flexible</b> option, the batch also forms with the waiting entities when one of these happens first: a <b>condition</b> becomes true, a <b>signal</b> arrives from a Signal block, or the <b>max wait time</b> since the first entity of the batch arrived has passed. Useful for loads, pallets or transport trips (e.g. the truck leaves full or after 30 min).</>,
  separate: <>It has two actions. <b>Split batch</b>: the entities of a temporary batch carry on again, each with its own attributes. <b>Duplicate</b>: creates copies of the entity with the same attributes; the original leaves through the <b>Original</b> exit and the copies through the <b>Copies</b> exit. Useful for orders that split into several tasks.</>,
  match: <>It has 2 to 5 <b>inputs</b>, each with its own queue (queue name + <code>_1</code>, <code>_2</code>, …). The entity waits in the queue of the input it arrived through. When there is an entity in <b>each</b> queue, they all leave at the same time, each through the exit with the number of its input. In the <b>match mode</b> by attribute, only entities with the same value of the chosen attribute leave together (e.g. the order number). With <b>Group together</b>, the matched entities leave as a group through exit 1 (the one from input 1 carries the others): <b>temporary</b>, undone by a Separate block, or <b>permanent</b>, in which the others leave the system. Useful for assembly or to match an order with its document.</>,
  record: <>Records an observation statistic whenever an entity passes. Types: <b>interval</b> (TNOW minus a stored time, by default <code>createTime</code>, i.e. the time in system), <b>time between passages</b>, <b>count</b> and <b>expression</b>. The report shows the arithmetic mean, standard deviation, minimum, maximum and number of observations.</>,
  dispose: <>Exit from the system: the entity is disposed and the time in system and exits per entity type are counted.</>,
  evStart: <>Routine run only once, at time 0. It is used to schedule the first event of each arrival type (with a <b>new entity</b>) and to set initial values. It has its own tab, the first one.</>,
  evEvent: <>Start of the routine of an event type (e.g. Arrival, End of service). The block name is the event name and the tab name. It is created with <b>＋ Event</b>; tapping the active tab again selects this block so you can rename it. Deleting this block deletes the whole routine.</>,
  evSchedule: <>Puts an event in the <b>future event list</b>, for time <code>TNOW + delay</code>. The delay is a constant, a distribution or an expression. The event carries an entity: the <b>current</b> one (that of the event being run), the <b>removed</b> one (the last one removed from a file in this routine) or a <b>new</b> one. A new entity is only created when the event occurs, so the time in system counts from then.</>,
  evInsert: <>Puts the entity (current or removed) into a <b>file</b>, according to its discipline (FIFO, LIFO or by attribute). Files are the queues and the <b>resource files</b>, which represent the busy units of a resource. Inserting into a full resource file is an error: check the capacity first with a Decide block, e.g. <code>NQ(Resource_Server) &lt; CapServer</code>.</>,
  evRemove: <>Removes an entity from a file. <b>First</b>: removes the first one according to the discipline, which becomes the <b>removed entity</b> of this routine; with the file empty the simulation stops with an error, so check first with a Decide block of type <b>Queue</b>. <b>Current entity</b>: removes the event's entity from the file, useful to release the server at an end of service. The time each entity spent in the file goes into the statistics.</>,
  evDispose: <>The entity (current or removed) leaves the system: the time in system and the exits are counted. Unlike Dispose in Process Flow, the routine continues to the next block. It makes visible the moment the entity leaves, which is what counts for the time in system.</>,
  evEnd: <>Ends the event routine: the engine goes back to the future event list and moves on to the next one. It has no exit. Every path of a routine ends in an End event block; an unconnected exit is a validation error.</>,
};

const BLOCK_HELP = tr(BLOCK_HELP_PT, BLOCK_HELP_EN);

/** Blocos de cada modo, para a Ajuda. */
const PROCESS_ONLY: BlockType[] = PALETTE_ORDER.filter((t) => !['assign', 'decide', 'record'].includes(t));
const EVENTS_ONLY: BlockType[] = ['evStart', 'evEvent', 'evSchedule', 'evInsert', 'evRemove', 'evDispose', 'evEnd'];
const SHARED: BlockType[] = ['decide', 'assign', 'record'];

const STAT_NOTE = tr('Valor acumulado desde o início (ou desde o fim do warm-up) até ao instante atual.', 'Cumulative value from the start (or from the end of the warm-up) to the current time.');
const isStat = (n: string) => ['TMF', 'TXF', 'NMF', 'NXF', 'NTF', 'NMO', 'NXO', 'TUR'].includes(n);

type Tab = 'inicio' | 'acontecimentos' | 'blocos' | 'funcoes' | 'resultados' | 'exemplos';
const TABS: [Tab, string][] = [['inicio', tr('Primeiros passos', 'Getting started')], ['acontecimentos', tr('Acontecimentos', 'Events')], ['blocos', tr('Blocos', 'Blocks')], ['funcoes', tr('Funções', 'Functions')], ['resultados', tr('Resultados', 'Results')], ['exemplos', tr('Exemplos', 'Examples')]];

/** Ajuda integrada: blocos, funções das expressões, leitura dos resultados e modelos de exemplo. */
export function HelpDialog({ onClose, onOpenExample }: { onClose: () => void; onOpenExample: (m: Model) => void }) {
  const [tab, setTab] = useState<Tab>('inicio');
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal help" role="dialog" aria-label={tr('Ajuda', 'Help')} onClick={(e) => e.stopPropagation()}>
        <div className="help-head">
        <div className="panel-title">
          {tr('Ajuda', 'Help')}
          <button className="icon-btn close" onClick={onClose} title={tr('Fechar', 'Close')}>✕</button>
        </div>
        <div className="help-tabs" role="tablist">
          {TABS.map(([t, label]) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{label}</button>
          ))}
        </div>
        </div>
        <div className="help-body">
          {tab === 'inicio' && tr(
            <>
              <p>Ao criar um modelo escolhe-se o <b>modo de simulação</b>, que fica fixo: <b>Fluxo do Processo</b> ou <b>{tr('Planeamento de Acontecimentos', 'Event Scheduling')}</b> (ver o separador Acontecimentos). O modo aparece junto ao nome do modelo.</p>
              <p>No Fluxo do Processo o modelo é um <b>fluxograma</b>: as entidades (clientes, peças, chamadas…) nascem num bloco <b>Criar</b>, percorrem os blocos pelas ligações e saem num bloco <b>Eliminar</b>.</p>
              <ol>
                <li><b>Adicionar blocos:</b> toque num bloco da paleta, ou arraste-o para o sítio certo. Largar um bloco sem ligações em cima de uma ligação mete-o entre os dois blocos.</li>
                <li><b>Ligar:</b> arraste da bolinha de saída de um bloco para outro bloco.</li>
                <li><b>Editar:</b> toque num bloco para ver as suas propriedades no painel. No separador <b>Modelo</b> definem-se recursos, variáveis, atributos e a duração da simulação.</li>
                <li><b>Expressões:</b> o botão <b>ƒx</b> abre o construtor, com operadores, algarismos e todas as funções.</li>
                <li><b>Validar:</b> o botão de estado no canto mostra os problemas do modelo; os blocos com problemas ficam marcados.</li>
                <li><b>Verificar fluxo</b> mostra algumas entidades a percorrer o modelo, passo a passo, com a explicação de cada decisão.</li>
                <li><b>Experiências</b>: escolha parâmetros (capacidades, durações, variáveis…), crie cenários com outros valores e simule-os todos com as mesmas sementes. Veja os resultados lado a lado, os gráficos por cenário e a comparação com a Base (t emparelhado, com correção de Bonferroni). “+ Indicador” junta qualquer valor do relatório ou uma expressão calculada no fim de cada replicação.</li>
                <li><b>Submodelos:</b> num modelo grande, selecione vários blocos (botão <b>Selecionar</b>) e toque em <b>▦ Agrupar</b>. Ficam numa só caixa, com entradas à esquerda e saídas à direita. Toque em <b>Abrir</b> (ou duas vezes na caixa) para ver e editar o conteúdo; a barra no topo mostra onde está e o botão <b>‹ Voltar</b> regressa ao nível de cima. Sem nada selecionado, o mesmo botão cria um submodelo vazio.</li>
                <li><b>Simular</b> corre as replicações e mostra os resultados em tabelas e gráficos.</li>
              </ol>
              <p className="panel-desc">Os modelos ficam guardados neste dispositivo (menu Modelos) e a app funciona sem internet.</p>
            </>,
            <>
              <p>When you create a model you choose the <b>simulation mode</b>, which is fixed: <b>Process Flow</b> or <b>Event Scheduling</b> (see the Events tab). The mode is shown next to the model name.</p>
              <p>In Process Flow the model is a <b>flowchart</b>: the entities (customers, parts, calls…) are born in a <b>Create</b> block, move through the blocks along the connections and leave at a <b>Dispose</b> block.</p>
              <ol>
                <li><b>Add blocks:</b> tap a block in the palette, or drag it to the right place. Dropping a block without connections on top of a connection inserts it between the two blocks.</li>
                <li><b>Connect:</b> drag from a block's exit dot to another block.</li>
                <li><b>Edit:</b> tap a block to see its properties in the panel. In the <b>Model</b> tab you define resources, variables, attributes and the simulation length.</li>
                <li><b>Expressions:</b> the <b>ƒx</b> button opens the builder, with operators, digits and all the functions.</li>
                <li><b>Validate:</b> the status button in the corner shows the model problems; blocks with problems are marked.</li>
                <li><b>Check flow</b> shows a few entities moving through the model, step by step, with the explanation of each decision.</li>
                <li><b>Experiments</b>: choose parameters (capacities, durations, variables…), create scenarios with other values and simulate them all with the same seeds. See the results side by side, the charts per scenario and the comparison with Base (paired t, with Bonferroni correction). “+ Indicator” adds any report value or an expression computed at the end of each replication.</li>
                <li><b>Submodels:</b> in a large model, select several blocks (<b>Select</b> button) and tap <b>▦ Group</b>. They go into a single box, with inputs on the left and exits on the right. Tap <b>Open</b> (or double-tap the box) to see and edit the contents; the bar at the top shows where you are and the <b>‹ Back</b> button returns to the level above. With nothing selected, the same button creates an empty submodel.</li>
                <li><b>Simulate</b> runs the replications and shows the results in tables and charts.</li>
              </ol>
              <p className="panel-desc">Models are stored on this device (Models menu) and the app works without internet.</p>
            </>
          )}

          {tab === 'acontecimentos' && tr(
            <>
              <p>No <b>{tr('Planeamento de Acontecimentos', 'Event Scheduling')}</b> o modelo descreve o que muda no sistema em cada tipo de <b>acontecimento</b> (chegada, fim de serviço, avaria…). Cada acontecimento tem a sua <b>rotina</b>, num separador próprio por baixo da barra de ferramentas; a rotina <b>Início</b> corre uma vez, no instante 0.</p>
              <h3>O ciclo da simulação</h3>
              <ol>
                <li>Retira da <b>lista de acontecimentos futuros</b> o acontecimento mais próximo (no mesmo instante, o que foi planeado primeiro).</li>
                <li>Avança o relógio, <code>TNOW</code>, para o instante desse acontecimento.</li>
                <li>Executa a rotina do acontecimento, bloco a bloco, até chegar a um <b>Terminar acontecimento</b>.</li>
                <li>Repete até ao fim da simulação.</li>
              </ol>
              <h3>Entidades, ficheiros e recursos</h3>
              <p>Cada acontecimento traz uma entidade, a <b>entidade atual</b>. O bloco Remover do ficheiro dá uma segunda, a <b>entidade retirada</b>; os blocos escolhem com qual trabalham. Nada acontece sozinho: uma entidade que não seja planeada, inserida num ficheiro ou eliminada deixa de existir.</p>
              <h3>Entidade atual e entidade retirada</h3>
              <ul>
                <li><b>Atual (A):</b> a entidade que veio com o acontecimento, a indicada no Planear acontecimento que o planeou. É a mesma do princípio ao fim da rotina, mesmo depois de um Eliminar entidade (eliminar só regista a saída do sistema). A rotina Início não tem entidade atual.</li>
                <li><b>Retirada (R):</b> não existe no início da rotina. Passa a existir quando um Remover do ficheiro «a primeira» (marcado <b>→R</b>) tira uma entidade de um ficheiro; um segundo Remover «a primeira» substitui-a pela nova.</li>
                <li>Cada bloco mostra no canto a entidade com que trabalha: <b>A</b>, <b>R</b> ou <b>N</b> (nova). No Planear, Inserir, Eliminar, Atribuir, Registar e Decidir escolhe-se qual. No Decidir, a escolha só conta para os atributos usados nas condições; <code>NEF()</code>, variáveis e <code>TNOW</code> são o estado do sistema.</li>
                <li>A validação percorre cada caminho da rotina: dá erro se um bloco usa a retirada antes de haver um Remover «a primeira» nesse caminho, ou se uma entidade já eliminada volta a ser planeada, inserida ou eliminada.</li>
                <li>No Verificar rotinas o token mostra <b>A</b> e o número da entidade atual e, depois de um Remover, a bolinha azul <b>R</b> com a entidade retirada.</li>
              </ul>
              <p>Os <b>ficheiros</b> declaram-se no painel do modelo. Uma fila de espera é um ficheiro; um recurso é um <b>ficheiro de recursos</b> (as unidades ocupadas) comparado com uma <b>variável de capacidade</b>. Ocupar é inserir no ficheiro de recursos e libertar é remover dele. O relatório mostra, para cada ficheiro, o tempo no ficheiro, o comprimento médio no tempo e as entradas, e para os ficheiros de recursos a utilização.</p>
              <h3>O padrão de um servidor com fila</h3>
              <p><b>Chegada:</b> planear a próxima chegada (entidade nova) · inserir a entidade atual na fila · Decidir do tipo <b>Recurso</b> (<code>NEF(Recurso) &lt; Capacidade</code>) · se não: Terminar acontecimento · se sim: remover a primeira da fila, inseri-la no ficheiro de recursos, planear o seu Fim de serviço e Terminar acontecimento.</p>
              <p><b>Fim de serviço:</b> remover a entidade atual do ficheiro de recursos · eliminá-la (ou mandá-la para a etapa seguinte) · Decidir do tipo <b>Fila</b> (<code>NEF(Fila) &gt; 0</code>) · se não: Terminar acontecimento · se sim: remover a primeira da fila, inseri-la no ficheiro de recursos, planear o seu Fim de serviço e Terminar acontecimento.</p>
              <p>O modelo inicial deste modo e os exemplos seguem este padrão. <b>Verificar rotinas</b> executa os acontecimentos um a um e mostra o que cada rotina fez, a lista de acontecimentos futuros e o conteúdo dos ficheiros. Um token percorre as ligações da rotina e, no Terminar acontecimento, salta para o separador do próximo acontecimento da lista. A vista <b>Tabela</b> mostra uma linha por acontecimento (TNOW, entidade, entidades em cada ficheiro, variáveis e lista de acontecimentos futuros), como num exercício feito à mão, e exporta para Excel (CSV) ou PDF.</p>
            </>,
            <>
              <p>In <b>Event Scheduling</b> the model describes what changes in the system at each type of <b>event</b> (arrival, end of service, breakdown…). Each event has its own <b>routine</b>, in its own tab below the toolbar; the <b>Start</b> routine runs once, at time 0.</p>
              <h3>The simulation cycle</h3>
              <ol>
                <li>Take the nearest event from the <b>future event list</b> (at the same time, the one scheduled first).</li>
                <li>Advance the clock, <code>TNOW</code>, to the time of that event.</li>
                <li>Run the event's routine, block by block, until it reaches an <b>End event</b> block.</li>
                <li>Repeat until the end of the simulation.</li>
              </ol>
              <h3>Entities, files and resources</h3>
              <p>Each event brings an entity, the <b>current entity</b>. The Remove from file block gives a second one, the <b>removed entity</b>; the blocks choose which one they work with. Nothing happens by itself: an entity that is not scheduled, inserted into a file or disposed ceases to exist.</p>
              <h3>Current entity and removed entity</h3>
              <ul>
                <li><b>Current (C):</b> the entity that came with the event, the one given in the Schedule event block that scheduled it. It stays the same from start to end of the routine, even after a Dispose entity (disposing only records the exit from the system). The Start routine has no current entity.</li>
                <li><b>Removed (R):</b> does not exist at the start of the routine. It exists once a Remove from file «first» (marked <b>→R</b>) takes an entity out of a file; a second Remove «first» replaces it with the new one.</li>
                <li>Each block shows in its corner the entity it works with: <b>C</b>, <b>R</b> or <b>N</b> (new). In Schedule, Insert, Dispose, Assign, Record and Decide you choose which. In Decide, the choice only matters for the attributes used in the conditions; <code>NQ()</code>, variables and <code>TNOW</code> are the system state.</li>
                <li>Validation follows each path of the routine: it is an error if a block uses the removed entity before there is a Remove «first» on that path, or if an already disposed entity is scheduled, inserted or disposed again.</li>
                <li>In Check routines the token shows <b>C</b> and the number of the current entity and, after a Remove, the blue <b>R</b> dot with the removed entity.</li>
              </ul>
              <p><b>Files</b> are declared in the model panel. A queue is a file; a resource is a <b>resource file</b> (the busy units) compared with a <b>capacity variable</b>. Seizing is inserting into the resource file and releasing is removing from it. For each file the report shows the time in file, the time-average length and the entries, and for resource files the utilization.</p>
              <h3>The pattern of a server with a queue</h3>
              <p><b>Arrival:</b> schedule the next arrival (new entity) · insert the current entity into the queue · Decide of type <b>Resource</b> (<code>NQ(Resource) &lt; Capacity</code>) · if not: End event · if so: remove the first from the queue, insert it into the resource file, schedule its End of service and End event.</p>
              <p><b>End of service:</b> remove the current entity from the resource file · dispose it (or send it to the next stage) · Decide of type <b>Queue</b> (<code>NQ(Queue) &gt; 0</code>) · if not: End event · if so: remove the first from the queue, insert it into the resource file, schedule its End of service and End event.</p>
              <p>The initial model of this mode and the examples follow this pattern. <b>Check routines</b> runs the events one by one and shows what each routine did, the future event list and the contents of the files. A token runs along the routine's connections and, at the End event, jumps to the tab of the next event in the list. The <b>Table</b> view shows one row per event (TNOW, entity, entities in each file, variables and future event list), as in an exercise done by hand, and exports to Excel (CSV) or PDF.</p>
            </>
          )}

          {tab === 'blocos' && ([[tr('Fluxo do Processo', 'Process Flow'), PROCESS_ONLY], [tr('Planeamento de Acontecimentos', 'Event Scheduling'), EVENTS_ONLY], [tr('Comuns aos dois modos', 'Common to both modes'), SHARED]] as const).map(([title, list]) => (
            <div key={title}>
              <h2 className="help-group">{title}</h2>
              {list.map((t) => {
                const b = BLOCK_CATALOG[t];
                return (
                  <section key={t} className="help-item">
                    <h3><span className="help-icon" style={{ background: b.color }}>{b.icon}</span>{b.label}</h3>
                    <p>{BLOCK_HELP[t] ?? b.description}</p>
                  </section>
                );
              })}
            </div>
          ))}

          {tab === 'blocos' && (
            <section className="help-item">
              {tr(<><h3><span className="help-icon" style={{ background: '#475569' }}>▦</span>Submodelo</h3>
              <p>Agrupa blocos numa só caixa, para os modelos grandes ficarem legíveis no iPhone e no iPad. Pode haver submodelos dentro de submodelos.</p>
              <ul>
                <li><b>Criar:</b> selecione os blocos e toque em <b>▦ Agrupar</b>. As ligações que entravam no grupo passam a usar as <b>entradas</b> do submodelo (uma por cada bloco de destino lá dentro) e as que saíam passam a usar as <b>saídas</b>. Sem seleção, o botão cria um submodelo vazio, com uma entrada e uma saída.</li>
                <li><b>Abrir:</b> toque em <b>Abrir</b> na caixa (ou duas vezes nela). Lá dentro, as entradas e saídas aparecem como pontos que se ligam aos blocos como qualquer outro. A barra no topo mostra o caminho; <b>‹ Voltar</b> sobe um nível.</li>
                <li><b>Editar:</b> no painel do submodelo muda-se o nome, os nomes das entradas e saídas, e acrescentam-se ou retiram-se portas.</li>
                <li><b>Desagrupar</b> devolve os blocos ao nível de cima, com as mesmas ligações. <b>Apagar</b> apaga o submodelo e tudo o que está dentro.</li>
              </ul>
              <p>O submodelo é só organização: a simulação, as filas (<code>Fila_</code> + nome do bloco), os recursos, as expressões, os parâmetros das Experiências e o Verificar fluxo funcionam como se os blocos estivessem no modelo principal. Os nomes dos blocos continuam a ter de ser únicos em todo o modelo. No Verificar fluxo, as entidades dentro de um submodelo fechado aparecem no fundo da caixa, com o contador «lá dentro».</p>
</>, <><h3><span className="help-icon" style={{ background: '#475569' }}>▦</span>Submodel</h3>
              <p>Groups blocks into a single box, so that large models stay readable on the iPhone and iPad. There can be submodels inside submodels.</p>
              <ul>
                <li><b>Create:</b> select the blocks and tap <b>▦ Group</b>. The connections that entered the group now use the submodel's <b>inputs</b> (one for each destination block inside) and those that left now use the <b>exits</b>. With no selection, the button creates an empty submodel, with one input and one exit.</li>
                <li><b>Open:</b> tap <b>Open</b> on the box (or double-tap it). Inside, the inputs and exits appear as dots that connect to blocks like any other. The bar at the top shows the path; <b>‹ Back</b> goes up one level.</li>
                <li><b>Edit:</b> in the submodel panel you change the name and the names of the inputs and exits, and add or remove ports.</li>
                <li><b>Ungroup</b> returns the blocks to the level above, with the same connections. <b>Delete</b> deletes the submodel and everything inside.</li>
              </ul>
              <p>The submodel is only organisation: the simulation, the queues (queue prefix + block name), the resources, the expressions, the Experiments parameters and Check flow work as if the blocks were in the main model. Block names must still be unique across the whole model. In Check flow, the entities inside a closed submodel appear at the bottom of the box, with the «inside» counter.</p>
</>)}
            </section>
          )}

          {tab === 'funcoes' && (
            <>
              <h3>{tr('Estado das filas e recursos', 'Queue and resource state')}</h3>
              <p className="panel-desc">{tr('Escreve-se o nome da função seguido da fila ou do recurso entre parênteses, por exemplo ', 'You write the function name followed by the queue or resource in parentheses, for example ')}<code>{tr('NEF(Fila_Atendimento)', 'NQ(Queue_Service)')}</code>{tr(' ou ', ' or ')}<code>{tr('NRL(Caixas)', 'NFR(Tellers)')}</code>.</p>
              <dl className="help-fns">
                {STATE_FUNCTIONS.map((f) => (
                  <div key={f.name}>
                    <dt><code>{fnDisplayName(f.name)}({f.arg === 'queue' ? tr('fila', 'queue') : tr('recurso', 'resource')})</code> {f.title}</dt>
                    <dd>{f.help.charAt(0).toUpperCase() + f.help.slice(1)}.{isStat(f.name) ? ` ${STAT_NOTE}` : ''}</dd>
                  </div>
                ))}
              </dl>
              <h3>{tr('Planeamento de Acontecimentos', 'Event Scheduling')}</h3>
              <p className="panel-desc">{tr('Neste modo as funções de filas recebem o nome de um ficheiro, ex.: ', 'In this mode the queue functions take the name of a file, e.g.: ')}<code>{tr('NEF(Recurso_Servidor)', 'NQ(Resource_Server)')}</code>{tr('. Não há funções de recursos: compare o ficheiro de recursos com a variável da capacidade.', '. There are no resource functions: compare the resource file with the capacity variable.')}</p>
              <dl className="help-fns">
                {EVENT_FUNCTIONS.map((f) => (
                  <div key={f.name}><dt><code>{fnDisplayName(f.name)}({tr('acontecimento', 'event')})</code> {f.title}</dt><dd>{f.help.charAt(0).toUpperCase() + f.help.slice(1)}{tr('. O nome do acontecimento escreve-se sem espaços nem acentos, ex.: ', '. The event name is written without spaces or accents, e.g.: ')}<code>{tr('NAF(Fim_de_servico)', 'NFE(End_of_service)')}</code>.</dd></div>
                ))}
              </dl>
              <h3>{tr('Valores especiais', 'Special values')}</h3>
              <dl className="help-fns">
                <div><dt><code>TNOW</code></dt><dd>{tr('Tempo atual da simulação.', 'Current simulation time.')}</dd></div>
                <div><dt><code>createTime</code></dt><dd>{tr('Instante em que a entidade foi criada (atributo automático).', 'Time the entity was created (automatic attribute).')}</dd></div>
                <div><dt><code>entityType</code></dt><dd>{tr('Tipo da entidade.', 'Entity type.')}</dd></div>
              </dl>
              <h3>{tr('Números aleatórios', 'Random numbers')}</h3>
              <dl className="help-fns">
                {RANDOM_SNIPPETS.map((s) => <div key={s.label}><dt><code>{s.label}</code></dt><dd>{s.help.charAt(0).toUpperCase() + s.help.slice(1)}.</dd></div>)}
              </dl>
              <h3>{tr('Funções matemáticas', 'Math functions')}</h3>
              <dl className="help-fns">
                {MATH_SNIPPETS.map((s) => <div key={s.label}><dt><code>{s.label}</code></dt><dd>{s.help.charAt(0).toUpperCase() + s.help.slice(1)}.</dd></div>)}
              </dl>
              <h3>{tr('Operadores', 'Operators')}</h3>
              <p><code>+ - * / ^ %</code> {tr('contas (potência e resto da divisão);', 'arithmetic (power and remainder);')} <code>== != &lt; &lt;= &gt; &gt;=</code> {tr('comparações;', 'comparisons;')} <code>and or not</code> {tr('lógica. Uma condição verdadeira vale 1 e falsa vale 0.', 'logic. A true condition is worth 1 and a false one 0.')}</p>
            </>
          )}

          {tab === 'resultados' && tr(
            <>
              <h3>Replicações e intervalo de confiança</h3>
              <p>Cada replicação é uma simulação independente (com números aleatórios diferentes). O relatório mostra a média entre replicações e a semi-amplitude do intervalo de confiança (t de Student). Com mais replicações o intervalo fica mais estreito.</p>
              <h3>Média aritmética e média no tempo</h3>
              <p>As observações (tempo de espera, blocos Registar) usam a <b>média aritmética</b>. Os valores contínuos (comprimento das filas, recursos ocupados, utilização) usam a <b>média no tempo</b>: cada valor pesa o tempo durante o qual se manteve.</p>
              <h3>Warm-up</h3>
              <p>No arranque o sistema está vazio, o que puxa as médias para baixo. O warm-up é o período inicial que fica de fora das estatísticas: todas as estatísticas reiniciam nesse instante.</p>
              <h3>Gráficos e método de Welch</h3>
              <p>O separador <b>Gráficos</b> mostra, ao longo do tempo, o número em cada fila, as unidades ocupadas de cada recurso e o número de entidades no sistema, em média entre replicações. A <b>média móvel de Welch</b> suaviza essa curva com uma janela de w intervalos para cada lado. Escolha o warm-up no instante em que a curva de Welch deixa de subir ou descer e passa a oscilar à volta de um nível estável. Se a curva estiver irregular, aumente w ou o número de replicações.</p>
            </>,
            <>
              <h3>Replications and confidence interval</h3>
              <p>Each replication is an independent simulation (with different random numbers). The report shows the mean across replications and the half-width of the confidence interval (Student's t). With more replications the interval becomes narrower.</p>
              <h3>Arithmetic mean and time average</h3>
              <p>Observations (waiting time, Record blocks) use the <b>arithmetic mean</b>. Continuous values (queue length, busy resources, utilization) use the <b>time average</b>: each value is weighted by the time it lasted.</p>
              <h3>Warm-up</h3>
              <p>At the start the system is empty, which pulls the means down. The warm-up is the initial period left out of the statistics: all statistics restart at that time.</p>
              <h3>Charts and Welch's method</h3>
              <p>The <b>Charts</b> tab shows, over time, the number in each queue, the busy units of each resource and the number of entities in the system, averaged across replications. The <b>Welch moving average</b> smooths that curve with a window of w intervals on each side. Choose the warm-up at the time when the Welch curve stops rising or falling and starts oscillating around a stable level. If the curve is irregular, increase w or the number of replications.</p>
            </>
          )}

          {tab === 'exemplos' && (
            <>
              <p className="panel-desc">{tr('Cada exemplo abre como um modelo novo na lista de Modelos. O modelo atual fica guardado.', 'Each example opens as a new model in the Models list. The current model is kept.')}</p>
              {DEMO_MODELS.map((d) => (
                <section key={d.key} className="help-item help-example">
                  <h3>{d.title} <span className={`mode-badge mode-${d.mode ?? 'process'}`}>{MODE_SHORT[d.mode ?? 'process']}</span></h3>
                  <p>{d.summary}</p>
                  <button className="primary-btn" onClick={() => onOpenExample(d.build())}>{tr('Abrir exemplo', 'Open example')}</button>
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
