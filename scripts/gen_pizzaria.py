import json, sys
def U(a,b,s): return {"type":"uniform","min":a,"max":b,"stream":s}
X=230; Y=130
blocks=[]
def blk(id,type,name,col,row,**p):
    blocks.append({"id":id,"type":type,"name":name,"position":{"x":col*X,"y":row*Y},**p})
def proc(id,name,col,row,res,dur,queue):
    blk(id,"process",name,col,row,action="seizeDelayRelease",resourceId=res,quantity=1,duration=dur,queueName=queue,queueDiscipline="FIFO")
blk("cria_tel","create","Chegada telefone",0,0,entityType="Pedido",interarrival=U(1,30,1),firstArrival=1)
blk("tipo_tel","assign","Marcar entrega (telefone)",1,0,assignments=[{"target":"attribute","name":"entrega","expression":"1"}])
proc("chamada","Atender chamada",2,0,"telefone",U(1,2,3),"Fila_Atender_chamada")
blk("cria_net","create","Chegada internet",0,1,entityType="Pedido",interarrival=U(5,120,2),firstArrival=2)
blk("tipo_net","assign","Marcar entrega (internet)",1,1,assignments=[{"target":"attribute","name":"entrega","expression":"1"}])
blk("cria_bal","create","Chegada balcão",0,2,entityType="Pedido",interarrival=U(1,10,7),firstArrival=4)
blk("tipo_bal","assign","Sem entrega",1,2,assignments=[{"target":"attribute","name":"entrega","expression":"0"},{"target":"variable","name":"Pedidos_balcao","expression":"Pedidos_balcao + 1"}])
blk("fila_cheia","decide","Fila do balcão cheia?",2,2,mode="condition",branches=[{"port":"sim","label":"Sim","condition":"NEF(Fila_Atender_ao_balcao) >= 5"}],elsePort="nao")
blk("desiste","dispose","Desiste",3,3)
proc("atend_bal","Atender ao balcão",3,2,"balcao",U(1,3,8),"Fila_Atender_ao_balcao")
proc("coze","Cozer piza",4,1,"forno",U(7,12,4),"Fila_Cozer_piza")
blk("ciclo_forno","record","Tempo entre pizas",5,1,statistic="Tempo entre pizas",kind="timeBetween")
blk("decide_entrega","decide","Para entregar?",6,1,mode="condition",branches=[{"port":"sim","label":"Sim","condition":"entrega == 1"}],elsePort="nao")
blk("ida","process","Viagem de ida",7,0,action="seizeDelay",resourceId="estafeta",quantity=1,duration=U(5,15,5),queueName="Fila_Viagem_de_ida",queueDiscipline="FIFO")
blk("regista","record","Tempo até entrega",8,0,statistic="Tempo até entrega",kind="interval",since="createTime")
blk("volta","process","Viagem de volta",9,0,action="delayRelease",resourceId="estafeta",quantity=1,duration=U(5,15,6),queueName="",queueDiscipline="FIFO")
blk("sai_entregue","dispose","Pedido entregue",10,0)
blk("regista_bal","record","Tempo no sistema (balcão)",7,2,statistic="Tempo no sistema balcão",kind="interval",since="createTime")
blk("sai_balcao","dispose","Levantado ao balcão",8,2)
links=[("cria_tel","tipo_tel"),("tipo_tel","chamada"),("chamada","coze"),
("cria_net","tipo_net"),("tipo_net","coze"),
("cria_bal","tipo_bal"),("tipo_bal","fila_cheia"),("fila_cheia","desiste","sim"),("fila_cheia","atend_bal","nao"),("atend_bal","coze"),
("coze","ciclo_forno"),("ciclo_forno","decide_entrega"),
("decide_entrega","ida","sim"),("ida","regista"),("regista","volta"),("volta","sai_entregue"),
("decide_entrega","regista_bal","nao"),("regista_bal","sai_balcao")]
conns=[{"id":f"c{i+1}","from":l[0],"fromPort":(l[2] if len(l)>2 else "out"),"to":l[1]} for i,l in enumerate(links)]
m={"formatVersion":1,"name":"Pizaria","description":"Exemplo: pedidos por telefone, internet e balcão, forno com 3 lugares e estafetas para as entregas. Os clientes do balcão desistem se a fila tiver 5 ou mais pessoas.",
"settings":{"runLength":100000,"warmUp":0,"replications":10,"seed":12345,"confidenceLevel":0.95,"timeUnit":"min"},
"resources":[{"id":"telefone","name":"Telefone","capacity":1},{"id":"balcao","name":"Balcão","capacity":1},{"id":"forno","name":"Forno","capacity":3},{"id":"estafeta","name":"Estafeta","capacity":3}],
"variables":[{"name":"Pedidos_balcao","initial":0}],"attributes":[{"name":"entrega","initial":0}],"timeStatistics":[{"name":"Pizas no forno e em espera","expression":"NRO(forno) + NEF(Fila_Cozer_piza)"},{"name":"Estafetas ocupados","expression":"NRO(estafeta)"}],"blocks":blocks,"connections":conns}
json.dump(m,open(sys.argv[1],"w",encoding="utf-8"),ensure_ascii=False,indent=2)
