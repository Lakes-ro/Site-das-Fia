// ============================================
// CONFIGURAÇÃO DO SUPABASE
// ============================================

const SUPABASE_URL     = 'https://mbdqwvwnukevpbkojaxt.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1iZHF3dndudWtldnBia29qYXh0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk5ODUyMTAsImV4cCI6MjA4NTU2MTIxMH0.2AuVVPpPPeiMzWUsxtCm8dWHq64_FIBUrPwhrNhblyY';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('❌ Credenciais Supabase ausentes em config.js');
}

window.SUPABASE_CONFIG = {
  url:     SUPABASE_URL,
  anonKey: SUPABASE_ANON_KEY
};
