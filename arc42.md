# Documentação de Arquitetura de Software — Cadernetta Rosa

**Modelo:** arc42 + C4 Model  
**Versão:** 1.0 (MVP)  
**Status:** Em desenvolvimento  

---

## 1. Diretrizes de Interface (UI/UX)
* **Identidade Visual:** Estética inspirada em softwares clássicos/retrô (bordas definidas, hierarquia clara, aparência tátil/utilitária) combinada com uma paleta colorida vibrante para diferenciar entradas, saídas, investimentos e categorias.



## 2. Requisitos Funcionais Detalhados 

### 2.1 Autenticação e Segurança de Acesso
* **RF01 — Cadastro de Conta:** Registro utilizando **e-mail**, **nome de usuário** (único) e **apelido** (opcional).
* **RF02 — Login com MFA (2FA):** Autenticação em duas etapas via **usuário/e-mail + senha**, seguida de envio de **token numérico/OTP por e-mail** para liberação da sessão.
* **RF03 — Recuperação de Senha:** Fluxo de redefinição de senha via link/código enviado ao e-mail cadastrado.

### 2.2 Onboarding (Primeiro Acesso)
Fluxo guiado obrigatório após o primeiro login para configurar o ambiente financeiro do usuário:
* **RF04 — Cadastro de Bancos/Instituições:** Registro dos nomes dos bancos/contas que o usuário utiliza (ex.: Nubank, Itaú, Carteira).
* **RF05 — Origens de Renda:** Cadastro das fontes de entrada (ex.: Salário, Freelance, Dividendos).
* **RF06 — Categorias de Despesa com Flag de Controle:** Cadastro de categorias personalizadas com a opção booleana **"Possui controle dedicado?"** (ex.: *Automóvel*). Categorias marcadas como controladas geram automaticamente **abas (tabs) dedicadas** na navegação inferior/secundária para acompanhamento isolado desses gastos.
* **RF07 — Perfil de Investimentos:** Pergunta inicial se o usuário investe; em caso positivo, permite cadastrar os nomes/ativos de seus investimentos.

### 2.3 Operação Financeira e Visualização
* **RF08 — Tela Principal (Dashboard Mensal + Anual):**
  * **Topo/Corpo Principal:** Filtro por mês/ano exibindo o saldo consolidado e o resumo das movimentações do período selecionado.
  * **Rodapé/Seção Inferior:** Dashboard analítico com visão consolidada anual (evolução de receitas x despesas ao longo dos meses).
* **RF09 — Tela de Entradas:** Lançamento de rendas vinculadas a uma origem de renda, banco/conta, valor e data.
* **RF10 — Tela de Despesas:** Lançamento de despesas contendo:
  * Data, valor, descrição, categoria e forma de pagamento (ex.: Pix, Débito, Crédito, Dinheiro).
  * **Regra de Parcelamento e Recorrência:** Suporte a compras parceladas com indicador sequencial (`01/02`, `02/02`, gerando ou projetando as parcelas futuras) ou marcação de despesa fixa recorrente (**`Mensal`**).
* **RF11 — Abas de Categorias Controladas:** Visualização filtrada em *tabs* para cada categoria marcada com controle especial no onboarding ou configurações.


## 3. Impacto na Arquitetura e Modelo de Dados (arc42 — Seções 5 e 8)

### 3.1 Ajustes no Supabase Auth (MFA e Login por Usuário)
* **Login por Nome de Usuário:** Como o Supabase Auth autentica nativamente por e-mail, criaremos uma tabela `profiles` (`id`, `username`, `nickname`, `email`, `onboarding_completed`) com uma função RPC segura para resolver o `username` para `email` no momento do login.
* **MFA por E-mail (OTP):** Utilização do fluxo de verificação de código por e-mail (`signInWithOtp` / verificação em duas etapas) integrado ao template de e-mail do Supabase Auth.

### 3.2 Modelo de Dados Expandido (PostgreSQL)
* **`profiles`:** `id (UUID, PK/FK auth.users)`, `username (TEXT, UNIQUE)`, `nickname (TEXT, NULLABLE)`, `has_investments (BOOLEAN)`, `onboarding_completed (BOOLEAN)`.
* **`banks`:** `id (UUID)`, `user_id (FK)`, `name (TEXT)`.
* **`income_sources`:** `id (UUID)`, `user_id (FK)`, `name (TEXT)`.
* **`expense_categories`:** `id (UUID)`, `user_id (FK)`, `name (TEXT)`, `has_dedicated_control (BOOLEAN)` *(define se vira uma Tab de controle)*.
* **`investments`:** `id (UUID)`, `user_id (FK)`, `name (TEXT)`.
* **`incomes` (Entradas):** `id (UUID)`, `user_id (FK)`, `bank_id (FK)`, `source_id (FK)`, `amount_cents (BIGINT)`, `description (TEXT)`, `received_date (DATE)`.
* **`expenses` (Despesas):** `id (UUID)`, `user_id (FK)`, `bank_id (FK)`, `category_id (FK)`, `amount_cents (BIGINT)`, `description (TEXT)`, `payment_method (TEXT)`, `expense_date (DATE)`, `recurrence_type (ENUM: 'single' | 'installment' | 'monthly')`, `installment_current (INT, NULLABLE)`, `installment_total (INT, NULLABLE)`, `installment_group_id (UUID, NULLABLE)`.

### 3.3 Decisões Arquiteturais Adicionais (ADRs)
* **ADR-07 — Agrupamento de Parcelas (`installment_group_id`):** Quando uma despesa é lançada como parcelada (ex.: `01/03`), o sistema gera os 3 registros futuros vinculados pelo mesmo `installment_group_id`, facilitando a visualização nos filtros mensais e no dashboard anual.
* **ADR-08 — Abas Dinâmicas por Categoria Controlada:** A barra de abas consulta `expense_categories WHERE has_dedicated_control = true`, renderizando dinamicamente as visões específicas sem necessidade de alterar o código para cada nova categoria criada pelo usuário.


## 4. Estratégia de Solução
* **Arquitetura BaaS + Edge Serverless:** O app mobile comunica-se diretamente com o **Supabase** para autenticação e persistência, enquanto operações de IA são isoladas em **Edge Functions**.
* **Offline-First / Fila de Cache Local:** Transações criadas sem conexão são gravadas em uma fila local no dispositivo e sincronizadas automaticamente com o PostgreSQL quando a rede retorna.
* **Human-in-the-Loop na IA:** A leitura de notas fiscais apenas pré-preenche o formulário na tela; nenhuma transação é gravada sem revisão e confirmação explícita do usuário.
* **Provedor de IA Agnóstico (Adapter Pattern):** A Edge Function encapsula o contrato de entrada e saída com a IA, permitindo trocar o provedor (ex.: Gemini, Groq, OpenRouter) sem alterar o app mobile.



## 5. Visão de Blocos de Construção (C4 Model — Níveis 2 e 3)

### 5.1 Contêineres do Sistema (C4 — Nível 2)
| Contêiner | Tecnologia | Responsabilidade Principal |
| :--- | :--- | :--- |
| **App Mobile (Cadernetta Rosa)** | React Native / Expo | Interface do usuário, captura de comprovantes, gerenciamento da fila de cache offline e exibição do saldo. |
| **Cache / Fila Local** | SQLite / AsyncStorage (Device) | Armazenamento local do estado em cache e fila de sincronização de transações offline. |
| **Supabase Auth** | GoTrue (Supabase) | Cadastro, login via e-mail/senha, gestão de sessão e emissão de tokens JWT. |
| **Banco de Dados** | PostgreSQL (Supabase) | Persistência relacional de categorias e transações financeiras com políticas de RLS. |
| **Orquestrador de IA** | Supabase Edge Functions (Deno/TS) | Ponte segura entre o app e a API externa de IA; processa imagens em memória sem persistir arquivos. |

### 5.2 Componentes Internos (C4 — Nível 3)

#### App Mobile (Cadernetta Rosa)
* **Auth Module:** Fluxos de cadastro/login (e-mail e senha) e renovação de sessão JWT.
* **Dashboard & Saldo:** Exibe saldo consolidado (`Entradas - Saídas`) e extrato recente (lendo do cache local e atualizando via Supabase).
* **Transaction Form & Scanner:** Formulário de lançamento manual e captura de câmera/galeria, recebendo sugestões da IA para revisão do usuário.
* **Category Manager:** Criação e edição das categorias personalizadas do usuário.
* **Sync Engine (Offline Queue):** Intercepta criações/edições offline, enfileira localmente e sincroniza em lote ao detectar conexão.
* **AI Assistant View:** Interface de perguntas sobre gastos pessoais.

#### Back-end (Supabase)
* **PostgreSQL + RLS:** Tabelas `categories` e `transactions` isoladas por `auth.uid()`.
* **Receipt & Category Function:** Recebe imagem (volátil) ou descrição textual, consulta o provedor de IA, devolve `{ amount_cents, date, description, suggested_category_id }` e descarta a imagem.
* **Financial Q&A Function:** Agrega os dados financeiros do usuário autenticado, envia como contexto restrito à IA e retorna a resposta.



## 6. Visão de Execução (Cenários Principais)

### 6.1 Registro de Despesa via Comprovante (com Descarte e Revisão)
1. **Captura:** O usuário fotografa o comprovante no `Transaction Form & Scanner`.
2. **Extração Volátil:** O app envia a imagem para a `Receipt & Category Function` (Edge Function). A função aciona a API de IA e **descarta a imagem imediatamente** após receber o JSON estruturado.
3. **Revisão Humana:** O app preenche o formulário na tela com valor, data, descrição e categoria sugerida.
4. **Confirmação:** O usuário revisa/ajusta os dados e toca em **Salvar**.
5. **Persistência / Cache:** Se houver internet, grava no `PostgreSQL` e atualiza o cache local; se estiver offline, grava na `Sync Engine (Offline Queue)` e atualiza o saldo local provisório.

### 6.2 Sincronização da Fila Offline
1. O `Sync Engine` detecta o restabelecimento da conexão de rede.
2. Envia as transações pendentes em ordem cronológica para o `PostgreSQL` (com UUID gerado no cliente para garantir idempotência e evitar duplicidade).
3. Marca os itens locais como sincronizados e atualiza o estado consolidado.



## 7. Visão de Implantação
* **Cliente Mobile:** Empacotado via Expo (EAS Build) para instalação em dispositivos Android (APK/AAB) e iOS.
* **Infraestrutura Nuvem:** Projeto hospedado na região mais próxima no **Supabase Cloud (Free Tier)**, contendo banco PostgreSQL, Auth e Edge Functions implantadas via Supabase CLI.
* **Variáveis de Ambiente:** Chaves públicas (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) no app mobile; chaves privadas (`AI_API_KEY`) armazenadas exclusivamente no cofre de *Secrets* do Supabase.



## 8. Conceitos Transversais

### 8.1 Modelo de Dados Relacional
* **`categories`**
  * `id` (UUID, PK)
  * `user_id` (UUID, FK -> `auth.users.id`)
  * `name` (TEXT, NOT NULL)
  * `type` (TEXT, CHECK: `'income'` | `'expense'`)
  * `created_at` (TIMESTAMPTZ)
* **`transactions`**
  * `id` (UUID, PK — gerado no cliente para suportar fila offline sem conflito)
  * `user_id` (UUID, FK -> `auth.users.id`)
  * `category_id` (UUID, FK -> `categories.id`)
  * `type` (TEXT, CHECK: `'income'` | `'expense'`)
  * `amount_cents` (BIGINT, NOT NULL — armazenado em centavos para precisão exata)
  * `description` (TEXT)
  * `transaction_date` (DATE, NOT NULL)
  * `created_at` (TIMESTAMPTZ)

### 8.2 Segurança e Privacidade (LGPD)
* **Row Level Security (RLS):** Ativado em todas as tabelas com políticas `USING (auth.uid() = user_id)` e `WITH CHECK (auth.uid() = user_id)`.
* **Zero Retenção de Comprovantes:** Nenhuma imagem de nota fiscal é salva no Supabase Storage ou em logs.
* **Autenticação:** E-mail e senha gerenciados pelo Supabase Auth com tokens JWT de curta duração.



## 9. Decisões Arquiteturais (ADRs)

* **ADR-01 — Supabase como BaaS Único:** Escolhido para atender à restrição de custo zero no MVP, unificando autenticação, PostgreSQL e Edge Functions sem manutenção de servidores.
* **ADR-02 — Armazenamento de Valores em Centavos (`BIGINT`):** Evita erros de arredondamento inerentes a tipos `FLOAT`/`DOUBLE` em operações financeiras.
* **ADR-03 — Descarte Imediato de Imagens de Comprovantes:** Economiza a cota gratuita de 1 GB do Supabase Storage e reduz riscos de privacidade caso o comprovante contenha dados sensíveis (ex.: CPF na nota).
* **ADR-04 — Revisão Humana Obrigatória após OCR/IA:** Garante integridade dos lançamentos financeiros contra eventuais falhas de leitura da IA.
* **ADR-05 — Provedor de IA Desacoplado via Edge Function:** Permite testar e alternar entre modelos gratuitos (Gemini, Groq, etc.) durante o desenvolvimento sem quebrar o app.
* **ADR-06 — Fila de Cache Local com UUID no Cliente:** Permite uso contínuo em locais sem sinal (ex.: supermercados ao escanear notas) com sincronização posterior segura e idempotente.



## 10. Requisitos de Qualidade (Cenários Detalhados)
* **Desempenho:** O lançamento manual de uma receita/despesa deve ser concluído em menos de 1 segundo no cache local, sem bloquear a interface pela rede.
* **Disponibilidade Offline:** O usuário deve conseguir visualizar seu último saldo conhecido e enfileirar novos lançamentos mesmo em modo avião.
* **Custo:** O consumo mensal de banco de dados deve permanecer abaixo de 500 MB (limite do plano gratuito do Supabase).



## 11. Riscos e Dívidas Técnicas

| Risco / Dívida Técnica | Probabilidade | Impacto | Estratégia de Mitigação |
| :--- | :--- | :--- | :--- |
| **Limites de Rate Limit na API gratuita de IA** | Média | Médio | Implementar tratamento amigável no app para fallback manual caso a cota gratuita da IA atinja o limite momentâneo. |
| **Pausa por inatividade no Supabase Free Tier** | Alta (após 7 dias sem uso) | Alto | Documentar rotina de uso/ping periódico ou migração futura caso o app entre em produção contínua. |
| **Leitura offline de comprovantes** | Média | Baixo | Como a IA exige internet, caso o usuário fotografe sem rede, a fila local pode armazenar temporariamente a imagem no dispositivo até a sincronização (ou solicitar preenchimento manual). |
| **Ausência de múltiplas contas/carteiras no MVP** | Baixa | Baixo | Dívida técnica intencional para manter o MVP simples; a tabela `accounts` poderá ser adicionada futuramente sem quebrar `transactions`. |



## 12. Glossário
*(Seção reservada para preenchimento ao final do desenvolvimento com os termos consolidados do código e do domínio da Cadernetta Rosa.)*