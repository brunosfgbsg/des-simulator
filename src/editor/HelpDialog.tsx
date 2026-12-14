import { useState, type ReactNode } from 'react';
import type { BlockType, Model } from '../model/types';
import { MODE_SHORT } from '../model/types';
import { EVENT_FUNCTIONS, STATE_FUNCTIONS } from '../model/expr';
import { DEMO_MODELS } from '../model/examples/demos';
import { BLOCK_CATALOG, PALETTE_ORDER } from './blockCatalog';
import { MATH_SNIPPETS, RANDOM_SNIPPETS } from './ExprHelper';

/** Explicação detalhada de cada bloco. Blocos sem entrada aqui mostram a descrição do catálogo. */
const BLOCK_HELP: Partial<Record<BlockType, ReactNode>> = {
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
  evInsert: <>Põe a entidade (atual ou retirada) num <b>ficheiro</b>, segundo a disciplina dele (FIFO, LIFO ou por atributo). Os ficheiros são as filas de espera e os <b>ficheiros de ativos</b>, que representam as unidades ocupadas de um recurso. Inserir num ficheiro de ativos cheio dá erro: antes, verifique a capacidade com um Decidir, ex.: <code>NEF(Ativo_Servidor) &lt; CapServidor</code>.</>,
  evRemove: <>Retira uma entidade de um ficheiro. <b>A primeira</b>: retira a primeira segundo a disciplina, que passa a ser a <b>entidade retirada</b> desta rotina; com o ficheiro vazio a simulação para com erro, por isso verifique antes com um Decidir do tipo <b>Fila</b>. <b>A entidade atual</b>: retira do ficheiro a entidade do acontecimento, útil para libertar o servidor num fim de serviço. O tempo que cada entidade esteve no ficheiro entra nas estatísticas.</>,
  evDispose: <>A entidade (atual ou retirada) sai do sistema: contam-se o tempo no sistema e as saídas. Ao contrário do Eliminar do Fluxo do Processo, a rotina continua no bloco seguinte. Torna visível o momento em que a entidade sai, que é o que conta para o tempo no sistema.</>,
  evEnd: <>Termina a rotina do acontecimento: o motor volta à lista de acontecimentos futuros e passa ao seguinte. Não tem saída. Cada caminho de uma rotina acaba num Terminar acontecimento; uma saída sem ligação é um erro de validação.</>,
};

/** Blocos de cada modo, para a Ajuda. */
const PROCESS_ONLY: BlockType[] = PALETTE_ORDER.filter((t) => !['assign', 'decide', 'record'].includes(t));
const EVENTS_ONLY: BlockType[] = ['evStart', 'evEvent', 'evSchedule', 'evInsert', 'evRemove', 'evDispose', 'evEnd'];
const SHARED: BlockType[] = ['decide', 'assign', 'record'];

const STAT_NOTE = 'Valor acumulado desde o início (ou desde o fim do warm-up) até ao instante atual.';
const isStat = (n: string) => ['TMF', 'TXF', 'NMF', 'NXF', 'NTF', 'NMO', 'NXO', 'TUR'].includes(n);

type Tab = 'inicio' | 'acontecimentos' | 'blocos' | 'funcoes' | 'resultados' | 'exemplos';
const TABS: [Tab, string][] = [['inicio', 'Primeiros passos'], ['acontecimentos', 'Acontecimentos'], ['blocos', 'Blocos'], ['funcoes', 'Funções'], ['resultados', 'Resultados'], ['exemplos', 'Exemplos']];

/** Ajuda integrada: blocos, funções das expressões, leitura dos resultados e modelos de exemplo. */
export function HelpDialog({ onClose, onOpenExample }: { onClose: () => void; onOpenExample: (m: Model) => void }) {
  const [tab, setTab] = useState<Tab>('inicio');
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal help" role="dialog" aria-label="Ajuda" onClick={(e) => e.stopPropagation()}>
        <div className="help-head">
        <div className="panel-title">
          Ajuda
          <button className="icon-btn close" onClick={onClose} title="Fechar">✕</button>
        </div>
        <div className="help-tabs" role="tablist">
          {TABS.map(([t, label]) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{label}</button>
          ))}
        </div>
        </div>
        <div className="help-body">
          {tab === 'inicio' && (
            <>
              <p>Ao criar um modelo escolhe-se o <b>modo de simulação</b>, que fica fixo: <b>Fluxo do Processo</b> ou <b>Planeamento de Acontecimentos</b> (ver o separador Acontecimentos). O modo aparece junto ao nome do modelo.</p>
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
            </>
          )}

          {tab === 'acontecimentos' && (
            <>
              <p>No <b>Planeamento de Acontecimentos</b> o modelo descreve o que muda no sistema em cada tipo de <b>acontecimento</b> (chegada, fim de serviço, avaria…). Cada acontecimento tem a sua <b>rotina</b>, num separador próprio por baixo da barra de ferramentas; a rotina <b>Início</b> corre uma vez, no instante 0.</p>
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
              <p>Os <b>ficheiros</b> declaram-se no painel do modelo. Uma fila de espera é um ficheiro; um recurso é um <b>ficheiro de ativos</b> (as unidades ocupadas) comparado com uma <b>variável de capacidade</b>. Ocupar é inserir no ficheiro de ativos e libertar é remover dele. O relatório mostra, para cada ficheiro, o tempo no ficheiro, o comprimento médio no tempo e as entradas, e para os ficheiros de ativos a utilização.</p>
              <h3>O padrão de um servidor com fila</h3>
              <p><b>Chegada:</b> planear a próxima chegada (entidade nova) · inserir a entidade atual na fila · Decidir do tipo <b>Ativo</b> (<code>NEF(Ativo) &lt; Capacidade</code>) · se não: Terminar acontecimento · se sim: remover a primeira da fila, inseri-la nos ativos, planear o seu Fim de serviço e Terminar acontecimento.</p>
              <p><b>Fim de serviço:</b> remover a entidade atual dos ativos · eliminá-la (ou mandá-la para a etapa seguinte) · Decidir do tipo <b>Fila</b> (<code>NEF(Fila) &gt; 0</code>) · se não: Terminar acontecimento · se sim: remover a primeira da fila, inseri-la nos ativos, planear o seu Fim de serviço e Terminar acontecimento.</p>
              <p>O modelo inicial deste modo e os exemplos seguem este padrão. <b>Verificar rotinas</b> executa os acontecimentos um a um e mostra o que cada rotina fez, a lista de acontecimentos futuros e o conteúdo dos ficheiros. Um token percorre as ligações da rotina e, no Terminar acontecimento, salta para o separador do próximo acontecimento da lista. A vista <b>Tabela</b> mostra uma linha por acontecimento (TNOW, entidade, entidades em cada ficheiro, variáveis e lista de acontecimentos futuros), como num exercício feito à mão, e exporta para Excel (CSV) ou PDF.</p>
            </>
          )}

          {tab === 'blocos' && ([['Fluxo do Processo', PROCESS_ONLY], ['Planeamento de Acontecimentos', EVENTS_ONLY], ['Comuns aos dois modos', SHARED]] as const).map(([title, list]) => (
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
              <h3><span className="help-icon" style={{ background: '#475569' }}>▦</span>Submodelo</h3>
              <p>Agrupa blocos numa só caixa, para os modelos grandes ficarem legíveis no iPhone e no iPad. Pode haver submodelos dentro de submodelos.</p>
              <ul>
                <li><b>Criar:</b> selecione os blocos e toque em <b>▦ Agrupar</b>. As ligações que entravam no grupo passam a usar as <b>entradas</b> do submodelo (uma por cada bloco de destino lá dentro) e as que saíam passam a usar as <b>saídas</b>. Sem seleção, o botão cria um submodelo vazio, com uma entrada e uma saída.</li>
                <li><b>Abrir:</b> toque em <b>Abrir</b> na caixa (ou duas vezes nela). Lá dentro, as entradas e saídas aparecem como pontos que se ligam aos blocos como qualquer outro. A barra no topo mostra o caminho; <b>‹ Voltar</b> sobe um nível.</li>
                <li><b>Editar:</b> no painel do submodelo muda-se o nome, os nomes das entradas e saídas, e acrescentam-se ou retiram-se portas.</li>
                <li><b>Desagrupar</b> devolve os blocos ao nível de cima, com as mesmas ligações. <b>Apagar</b> apaga o submodelo e tudo o que está dentro.</li>
              </ul>
              <p>O submodelo é só organização: a simulação, as filas (<code>Fila_</code> + nome do bloco), os recursos, as expressões, os parâmetros das Experiências e o Verificar fluxo funcionam como se os blocos estivessem no modelo principal. Os nomes dos blocos continuam a ter de ser únicos em todo o modelo. No Verificar fluxo, as entidades dentro de um submodelo fechado aparecem no fundo da caixa, com o contador «lá dentro».</p>
            </section>
          )}

          {tab === 'funcoes' && (
            <>
              <h3>Estado das filas e recursos</h3>
              <p className="panel-desc">Escreve-se o nome da função seguido da fila ou do recurso entre parênteses, por exemplo <code>NEF(Fila_Atendimento)</code> ou <code>NRL(Caixas)</code>.</p>
              <dl className="help-fns">
                {STATE_FUNCTIONS.map((f) => (
                  <div key={f.name}>
                    <dt><code>{f.name}({f.arg === 'queue' ? 'fila' : 'recurso'})</code> {f.title}</dt>
                    <dd>{f.help.charAt(0).toUpperCase() + f.help.slice(1)}.{isStat(f.name) ? ` ${STAT_NOTE}` : ''}</dd>
                  </div>
                ))}
              </dl>
              <h3>Planeamento de Acontecimentos</h3>
              <p className="panel-desc">Neste modo as funções de filas recebem o nome de um ficheiro, ex.: <code>NEF(Ativo_Servidor)</code>. Não há funções de recursos: compare o ficheiro de ativos com a variável da capacidade.</p>
              <dl className="help-fns">
                {EVENT_FUNCTIONS.map((f) => (
                  <div key={f.name}><dt><code>{f.name}(acontecimento)</code> {f.title}</dt><dd>{f.help.charAt(0).toUpperCase() + f.help.slice(1)}. O nome do acontecimento escreve-se sem espaços nem acentos, ex.: <code>NAF(Fim_de_servico)</code>.</dd></div>
                ))}
              </dl>
              <h3>Valores especiais</h3>
              <dl className="help-fns">
                <div><dt><code>TNOW</code></dt><dd>Tempo atual da simulação.</dd></div>
                <div><dt><code>createTime</code></dt><dd>Instante em que a entidade foi criada (atributo automático).</dd></div>
                <div><dt><code>entityType</code></dt><dd>Tipo da entidade.</dd></div>
              </dl>
              <h3>Números aleatórios</h3>
              <dl className="help-fns">
                {RANDOM_SNIPPETS.map((s) => <div key={s.label}><dt><code>{s.label}</code></dt><dd>{s.help.charAt(0).toUpperCase() + s.help.slice(1)}.</dd></div>)}
              </dl>
              <h3>Funções matemáticas</h3>
              <dl className="help-fns">
                {MATH_SNIPPETS.map((s) => <div key={s.label}><dt><code>{s.label}</code></dt><dd>{s.help.charAt(0).toUpperCase() + s.help.slice(1)}.</dd></div>)}
              </dl>
              <h3>Operadores</h3>
              <p><code>+ - * / ^ %</code> contas (potência e resto da divisão); <code>== != &lt; &lt;= &gt; &gt;=</code> comparações; <code>and or not</code> lógica. Uma condição verdadeira vale 1 e falsa vale 0.</p>
            </>
          )}

          {tab === 'resultados' && (
            <>
              <h3>Replicações e intervalo de confiança</h3>
              <p>Cada replicação é uma simulação independente (com números aleatórios diferentes). O relatório mostra a média entre replicações e a semi-amplitude do intervalo de confiança (t de Student). Com mais replicações o intervalo fica mais estreito.</p>
              <h3>Média aritmética e média no tempo</h3>
              <p>As observações (tempo de espera, blocos Registar) usam a <b>média aritmética</b>. Os valores contínuos (comprimento das filas, recursos ocupados, utilização) usam a <b>média no tempo</b>: cada valor pesa o tempo durante o qual se manteve.</p>
              <h3>Warm-up</h3>
              <p>No arranque o sistema está vazio, o que puxa as médias para baixo. O warm-up é o período inicial que fica de fora das estatísticas: todas as estatísticas reiniciam nesse instante.</p>
              <h3>Gráficos e método de Welch</h3>
              <p>O separador <b>Gráficos</b> mostra, ao longo do tempo, o número em cada fila, as unidades ocupadas de cada recurso e o número de entidades no sistema, em média entre replicações. A <b>média móvel de Welch</b> suaviza essa curva com uma janela de w intervalos para cada lado. Escolha o warm-up no instante em que a curva de Welch deixa de subir ou descer e passa a oscilar à volta de um nível estável. Se a curva estiver irregular, aumente w ou o número de replicações.</p>
            </>
          )}

          {tab === 'exemplos' && (
            <>
              <p className="panel-desc">Cada exemplo abre como um modelo novo na lista de Modelos. O modelo atual fica guardado.</p>
              {DEMO_MODELS.map((d) => (
                <section key={d.key} className="help-item help-example">
                  <h3>{d.title} <span className={`mode-badge mode-${d.mode ?? 'process'}`}>{MODE_SHORT[d.mode ?? 'process']}</span></h3>
                  <p>{d.summary}</p>
                  <button className="primary-btn" onClick={() => onOpenExample(d.build())}>Abrir exemplo</button>
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
