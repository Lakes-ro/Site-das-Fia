# Cápsula do Tempo Digital - PWA Familiar

## 📚 Descrição

Um PWA (Progressive Web App) privado e personalizável para famílias. Um espaço digital onde cada membro pode manter seu diário privado, compartilhar momentos no feed coletivo (6º Espaço), e conversar diretamente.

### ✨ Funcionalidades Principais

- **Diário Privado**: Espaço pessoal com segurança RLS (Row Level Security)
- **6º Espaço**: Feed coletivo onde todos compartilham momentos
- **Chat Privado**: Comunicação direta entre pai e filhas
- **Temas Personalizados**: Cada usuário pode customizar cores e fontes
- **Painel do Pai**: Acesso administrativo completo
- **Realtime**: Atualizações instantâneas no feed e chat
- **Upload de Mídia**: Suporte para fotos e vídeos

---

## 🚀 Instalação e Configuração

### 1️⃣ Configurar Supabase

#### Criar Projeto Supabase
1. Acesse [supabase.com](https://supabase.com)
2. Crie um novo projeto
3. Aguarde a inicialização do banco de dados

#### Executar Script SQL
1. Vá em **SQL Editor** no dashboard
2. Cole o conteúdo do arquivo `supabase-setup.sql`
3. Clique em **Run** para criar as tabelas e políticas RLS

#### Obter Credenciais
1. Vá em **Settings** → **API**
2. Copie:
   - **Project URL** (ex: `https://mbdqwvwnukevpbkojaxt.supabase.co`)
   - **anon public** key

### 2️⃣ Configurar o Projeto

#### Editar arquivo `js/config.js`

```javascript
const SUPABASE_URL = 'https://seu-projeto.supabase.co';
const SUPABASE_ANON_KEY = 'sua-anon-key-aqui';
```

### 3️⃣ Deploy

#### Opção A: Vercel (Recomendado)

1. **Criar Repositório GitHub**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/seu-usuario/capsula-tempo.git
   git push -u origin main
   ```

2. **Deploy na Vercel**
   - Acesse [vercel.com](https://vercel.com)
   - Clique em **New Project**
   - Importe seu repositório GitHub
   - Configure:
     - **Framework Preset**: Other
     - **Root Directory**: `./` (ou onde está o `index.html`)
     - **Build Command**: (deixe vazio)
     - **Output Directory**: `./` (ou `.` se os arquivos estão na raiz)
   - Clique em **Deploy**

#### Opção B: Netlify

1. **Criar arquivo `netlify.toml`** (na raiz):
   ```toml
   [build]
     publish = "."
   ```

2. **Deploy**
   - Arraste a pasta do projeto para [app.netlify.com/drop](https://app.netlify.com/drop)
   - Ou conecte com GitHub

#### Opção C: Supabase Hosting

```bash
npm install -g supabase
supabase login
supabase init
supabase hosting deploy
```

---

## 📁 Estrutura do Projeto

```
/
├── index.html              # Página de login/signup
├── app.html                # Dashboard principal
├── manifest.json           # Configuração PWA
├── supabase-setup.sql      # Script de setup do banco
├── css/
│   └── style.css           # Estilos globais
├── js/
│   ├── config.js           # 🔑 CREDENCIAIS SUPABASE (EDITAR)
│   ├── supabase-client.js  # Cliente Supabase
│   ├── auth.js             # Autenticação
│   ├── theme.js            # Sistema de temas
│   ├── diary.js            # Diário privado
│   ├── feed.js             # Feed coletivo
│   ├── chat.js             # Sistema de chat
│   └── app.js              # Orquestrador principal
└── README.md               # Este arquivo
```

---

## 🔐 Arquitetura de Segurança (RLS)

### Tabela `profiles`
- **Leitura**: Pública (autenticados)
- **Atualização**: Apenas o próprio usuário

### Tabela `entries`
- **Leitura**: 
  - Próprio usuário (privadas)
  - Todos (compartilhadas: `is_shared = true`)
  - Pai (todas)
- **Escrita/Deleção**: Dono ou Pai

### Tabela `messages`
- **Leitura**: Remetente, destinatário ou Pai
- **Escrita**: Qualquer autenticado
- **Atualização**: Apenas destinatário (para marcar como lido)

---

## 🎨 Sistema de Temas (Chameleon Engine)

Cada usuário pode personalizar:
- **Cor Principal** (`primary_color`)
- **Cor de Fundo** (`bg_color`)
- **Cor do Texto** (`text_color`)
- **Fonte** (`font_family`)

As configurações são salvas no campo `theme_settings` (JSONB) na tabela `profiles`.

---

## 📱 PWA Features

- **Instalavel**: Pode ser instalado como app nativo
- **Offline-ready**: Arquivos estáticos carregam offline
- **Responsivo**: Mobile-first design

---

## 👥 Roles e Permissões

### Pai
- Ver todos os diários (privados e compartilhados)
- Ver e participar de todas as conversas
- Deletar qualquer conteúdo
- Painel administrativo completo

### Filha
- Ver apenas seu próprio diário privado
- Ver feed compartilhado (6º Espaço)
- Conversar apenas com o pai
- Personalizar seu próprio tema

---

## 🐛 Troubleshooting

### Erro: "Configure suas credenciais Supabase"
➡️ Edite `js/config.js` com suas credenciais reais

### Feed/Chat não atualiza em tempo real
➡️ Verifique se Realtime está habilitado no Supabase:
- Dashboard → Database → Replication → Enable para `entries` e `messages`

### Erro de CORS
➡️ Adicione sua URL de deploy em:
- Supabase Dashboard → Authentication → URL Configuration → Site URL

### Upload de imagem falha
➡️ Verifique:
1. Bucket `family-media` foi criado (via SQL)
2. Políticas de Storage estão ativas

---

## 📦 Próximos Passos

- [ ] Adicionar notificações push
- [ ] Implementar busca no diário
- [ ] Adicionar tags/categorias para entradas
- [ ] Sistema de reações (curtidas) no feed
- [ ] Export de diário em PDF
- [ ] Dark/Light mode automático

---

## 📝 Licença

Projeto pessoal - Uso familiar privado

---

## 👨‍👩‍👧‍👧 Sobre

Criado com ❤️ para preservar e compartilhar memórias familiares de forma segura e personalizada.
