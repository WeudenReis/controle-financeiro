# Instrução para o Claude Cowork — Credenciais Open Finance (Pluggy)

## Contexto

Tenho um app de controle financeiro pessoal em Next.js que roda 100% local
(localhost, dados no localStorage do navegador, sem login). A integração com
Open Finance via **Pluggy** (agregador brasileiro) já está programada e pronta
no código — só faltam as credenciais da API. Eu tenho CNPJ, o que permite
contratar o serviço.

## Sua tarefa

1. **Criar/configurar a conta na Pluggy**
   - Acesse https://dashboard.pluggy.ai e me guie na criação da conta
     (cadastro com e-mail e dados da empresa/CNPJ).
   - A Pluggy tem ambiente **sandbox gratuito** — o objetivo inicial é obter
     acesso a ele para testarmos a integração de ponta a ponta.

2. **Obter as credenciais da API**
   - No dashboard da Pluggy, localize a seção de **API Keys / Applications**.
   - Copie o `CLIENT_ID` e o `CLIENT_SECRET`.
   - Me entregue os dois valores claramente identificados, para eu colar no
     arquivo `.env.local` do projeto nas linhas:
     ```
     PLUGGY_CLIENT_ID=
     PLUGGY_CLIENT_SECRET=
     ```

3. **Pesquisar o caminho para produção** (segunda prioridade)
   - Resuma: planos e preços da Pluggy para uso em produção com CNPJ,
     o que o plano gratuito/trial permite (quantas conexões reais de banco),
     e requisitos de contrato/compliance.
   - Se a Pluggy tiver alguma trava no cadastro, avalie como alternativa a
     **Belvo** (https://dashboard.belvo.com) e me diga qual caminho seguir.

## Como validaremos (não precisa fazer, só saber)

Com as credenciais no `.env.local`, o teste será em http://localhost:3001/settings
→ botão **"Conectar banco"** → na lista aparece o banco de testes "Pluggy Bank"
(sandbox) → login com usuário `user-ok` e senha `password-ok` → as transações
de exemplo são importadas para o app automaticamente.

## Resultado esperado

- `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` prontos para colar no `.env.local`.
- Um resumo curto de custos/limites para produção.
