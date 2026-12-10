# Fisio App

Domínio de gestão profissional de um fisioterapeuta autônomo (agenda, prontuário clínico e controle financeiro para atendimentos em consultório e em domicílio).

## Language

### Pessoas e Agenda

**Paciente**:
Pessoa atendida pelo fisioterapeuta, com status `ativo` ou `inativo`; entidade raiz da linha do tempo de **Consultas**, **Avaliações**, **Pacotes** e **Cobranças**.
_Avoid_: Cliente, Usuário

**Consulta**:
Compromisso agendado com um **Paciente** (tipo `avaliação` ou `acompanhamento`), com estados `agendada`, `realizada`, `cancelada` ou `falta`, representando tanto o horário na agenda quanto o atendimento e seu desfecho.
_Avoid_: Sessão, Agendamento, Atendimento

**Recorrência**:
Série que materializa **Consultas** individuais periódicas na agenda, permitindo editar ou cancelar uma **Consulta** isolada ou a série a partir de uma data.
_Avoid_: Regra de agenda, Repetição

**Modalidade**:
Forma de realização de uma **Consulta**, podendo ser em **Consultório** ou em domicílio (usando por padrão o endereço do **Paciente**, sobrescrevível por **Consulta**).
_Avoid_: Tipo de local, Categoria

**Consultório**:
Local fixo único configurado pelo fisioterapeuta (nome e endereço) para **Consultas** na **Modalidade** consultório.
_Avoid_: Clínica, Sala

### Clínico

**Prontuário**:
Visão cronológica consolidada de todas as **Avaliações** e **Evoluções** de um **Paciente**, existente automaticamente sem precisar ser criada à parte.
_Avoid_: Ficha clínica, Histórico médico

**Avaliação**:
Registro clínico inicial (ou de reavaliação) de um **Paciente**, vinculado opcionalmente a uma **Consulta** do tipo avaliação.
_Avoid_: Anamnese, Ficha inicial

**Evolução**:
Registro clínico do que ocorreu em uma **Consulta** específica (0 ou 1 por **Consulta**, podendo ser preenchida após o atendimento).
_Avoid_: Nota de sessão, Relato

### Financeiro

**Pacote**:
Crédito de um número fechado de **Consultas** contratado por um **Paciente** (status `ativo`, `concluído` ou `cancelado`); um **Paciente** pode ter múltiplos **Pacotes** ativos e cada **Consulta** vinculada consome um **Pacote** específico.
_Avoid_: Plano, Combo

**Cobrança**:
Valor financeiro integral a receber de um **Paciente**, originado de uma **Consulta** avulsa ou de um **Pacote**, com status `pendente`, `paga` (registrando a data de pagamento) ou `cancelada`.
_Avoid_: Lançamento, Fatura, Conta, Pagamento
