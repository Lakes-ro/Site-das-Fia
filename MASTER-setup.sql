-- ============================================
-- CÁPSULA DO TEMPO DIGITAL — SQL MASTER
-- Versão consolidada — inclui TODAS as tabelas.
-- Idempotente: pode rodar múltiplas vezes.
-- Execute ESTE arquivo e ignore os outros SQLs.
-- ============================================

-- ============================================
-- 1. TABELAS CORE
-- ============================================

CREATE TABLE IF NOT EXISTS profiles (
  id             UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name      TEXT,
  username       TEXT UNIQUE,
  role           TEXT NOT NULL DEFAULT 'filha' CHECK (role IN ('pai', 'filha')),
  avatar_url     TEXT,
  theme_settings JSONB,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE TABLE IF NOT EXISTS entries (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  is_shared  BOOLEAN DEFAULT FALSE,
  media_urls TEXT[],
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  to_user_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content         TEXT NOT NULL,
  is_read         BOOLEAN DEFAULT FALSE,
  conversation_id UUID,  -- null = mensagem direta pai↔filha
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS conversation_id UUID;

-- ============================================
-- 2. TABELAS SOCIAIS
-- ============================================

CREATE TABLE IF NOT EXISTS reactions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id   UUID NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  emoji      TEXT NOT NULL DEFAULT '❤️',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(entry_id, user_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id   UUID NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content    TEXT NOT NULL CHECK (char_length(content) <= 1000),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 3. TABELAS DE FEATURES
-- ============================================

CREATE TABLE IF NOT EXISTS conversations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_a UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  participant_b UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(
    LEAST(participant_a::text, participant_b::text),
    GREATEST(participant_a::text, participant_b::text)
  )
);

ALTER TABLE messages
  ADD CONSTRAINT IF NOT EXISTS fk_messages_conversation
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS birthdays (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  day        INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
  month      INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS time_capsules (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content     TEXT NOT NULL,
  reveal_date DATE NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 4. TRIGGER — role por e-mail
-- ⚠️  Altere o e-mail do pai se necessário
-- ============================================

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
BEGIN
  IF NEW.email = 'rogerhugosantos@gmail.com' THEN
    v_role := 'pai';
  ELSE
    v_role := 'filha';
  END IF;

  INSERT INTO public.profiles (id, full_name, username, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'username',  ''),
    v_role
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name  = EXCLUDED.full_name,
    username   = EXCLUDED.username,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ============================================
-- 5. REALTIME
-- ============================================

ALTER PUBLICATION supabase_realtime ADD TABLE entries;
ALTER PUBLICATION supabase_realtime ADD TABLE messages;
ALTER PUBLICATION supabase_realtime ADD TABLE reactions;
ALTER PUBLICATION supabase_realtime ADD TABLE comments;
ALTER PUBLICATION supabase_realtime ADD TABLE conversations;

-- ============================================
-- 6. STORAGE
-- ============================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('family-media', 'family-media', true)
ON CONFLICT (id) DO NOTHING;

-- ============================================
-- 7. RLS — profiles
-- ============================================

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select" ON profiles;
CREATE POLICY "profiles_select" ON profiles
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "profiles_update" ON profiles;
CREATE POLICY "profiles_update" ON profiles
  FOR UPDATE USING (auth.uid() = id);

-- ============================================
-- 8. RLS — entries
-- ============================================

ALTER TABLE entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "entries_select" ON entries;
CREATE POLICY "entries_select" ON entries
  FOR SELECT USING (
    user_id = auth.uid()
    OR is_shared = TRUE
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pai')
  );

DROP POLICY IF EXISTS "entries_insert" ON entries;
CREATE POLICY "entries_insert" ON entries
  FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "entries_update" ON entries;
CREATE POLICY "entries_update" ON entries
  FOR UPDATE USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pai')
  );

DROP POLICY IF EXISTS "entries_delete" ON entries;
CREATE POLICY "entries_delete" ON entries
  FOR DELETE USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pai')
  );

-- ============================================
-- 9. RLS — messages
-- ============================================

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "messages_select" ON messages;
CREATE POLICY "messages_select" ON messages
  FOR SELECT USING (
    from_user_id = auth.uid()
    OR to_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pai')
    OR EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = messages.conversation_id
        AND (c.participant_a = auth.uid() OR c.participant_b = auth.uid())
    )
  );

DROP POLICY IF EXISTS "messages_insert" ON messages;
CREATE POLICY "messages_insert" ON messages
  FOR INSERT WITH CHECK (from_user_id = auth.uid());

DROP POLICY IF EXISTS "messages_update" ON messages;
CREATE POLICY "messages_update" ON messages
  FOR UPDATE USING (to_user_id = auth.uid());

-- ============================================
-- 10. RLS — reactions
-- ============================================

ALTER TABLE reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reactions_select" ON reactions;
CREATE POLICY "reactions_select" ON reactions
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "reactions_insert" ON reactions;
CREATE POLICY "reactions_insert" ON reactions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "reactions_delete" ON reactions;
CREATE POLICY "reactions_delete" ON reactions
  FOR DELETE USING (auth.uid() = user_id);

-- ============================================
-- 11. RLS — comments
-- ============================================

ALTER TABLE comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "comments_select" ON comments;
CREATE POLICY "comments_select" ON comments
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "comments_insert" ON comments;
CREATE POLICY "comments_insert" ON comments
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "comments_delete" ON comments;
CREATE POLICY "comments_delete" ON comments
  FOR DELETE USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pai')
  );

-- ============================================
-- 12. RLS — conversations
-- ============================================

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "conversations_select" ON conversations;
CREATE POLICY "conversations_select" ON conversations
  FOR SELECT USING (
    auth.uid() = participant_a
    OR auth.uid() = participant_b
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pai')
  );

DROP POLICY IF EXISTS "conversations_insert" ON conversations;
CREATE POLICY "conversations_insert" ON conversations
  FOR INSERT WITH CHECK (
    auth.uid() = participant_a OR auth.uid() = participant_b
  );

-- ============================================
-- 13. RLS — birthdays
-- ============================================

ALTER TABLE birthdays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "birthdays_select" ON birthdays;
CREATE POLICY "birthdays_select" ON birthdays
  FOR SELECT USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'pai')
  );

DROP POLICY IF EXISTS "birthdays_insert" ON birthdays;
CREATE POLICY "birthdays_insert" ON birthdays
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "birthdays_delete" ON birthdays;
CREATE POLICY "birthdays_delete" ON birthdays
  FOR DELETE USING (auth.uid() = user_id);

-- ============================================
-- 14. RLS — time_capsules (100% privado)
-- Nem o pai vê — por design intencional
-- ============================================

ALTER TABLE time_capsules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "capsules_select" ON time_capsules;
CREATE POLICY "capsules_select" ON time_capsules
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "capsules_insert" ON time_capsules;
CREATE POLICY "capsules_insert" ON time_capsules
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "capsules_delete" ON time_capsules;
CREATE POLICY "capsules_delete" ON time_capsules
  FOR DELETE USING (auth.uid() = user_id);

-- ============================================
-- 15. RLS — Storage
-- ============================================

DROP POLICY IF EXISTS "storage_select" ON storage.objects;
CREATE POLICY "storage_select" ON storage.objects
  FOR SELECT USING (bucket_id = 'family-media');

DROP POLICY IF EXISTS "storage_insert" ON storage.objects;
CREATE POLICY "storage_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'family-media'
    AND auth.role() = 'authenticated'
  );

-- ============================================
-- 16. ÍNDICES
-- ============================================

CREATE INDEX IF NOT EXISTS idx_entries_user      ON entries(user_id);
CREATE INDEX IF NOT EXISTS idx_entries_shared    ON entries(is_shared);
CREATE INDEX IF NOT EXISTS idx_messages_from     ON messages(from_user_id);
CREATE INDEX IF NOT EXISTS idx_messages_to       ON messages(to_user_id);
CREATE INDEX IF NOT EXISTS idx_messages_read     ON messages(is_read);
CREATE INDEX IF NOT EXISTS idx_messages_conv     ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_reactions_entry   ON reactions(entry_id);
CREATE INDEX IF NOT EXISTS idx_comments_entry    ON comments(entry_id);
CREATE INDEX IF NOT EXISTS idx_conversations_a   ON conversations(participant_a);
CREATE INDEX IF NOT EXISTS idx_conversations_b   ON conversations(participant_b);
CREATE INDEX IF NOT EXISTS idx_birthdays_user    ON birthdays(user_id);
CREATE INDEX IF NOT EXISTS idx_birthdays_date    ON birthdays(month, day);
CREATE INDEX IF NOT EXISTS idx_capsules_user     ON time_capsules(user_id);
CREATE INDEX IF NOT EXISTS idx_capsules_reveal   ON time_capsules(reveal_date);

-- ============================================
-- CONCLUÍDO ✅
-- Todas as 8 tabelas, trigger, RLS e índices.
-- ============================================
