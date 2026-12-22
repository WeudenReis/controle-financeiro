-- Relógio dos lembretes. Rodar uma vez no Supabase, como `postgres`, depois da migração 0006 (não é migração do Drizzle:
-- o banco local não tem pg_cron). Rodar de novo só atualiza.
-- De minuto em minuto o próprio banco olha se há lembrete vencido ou se é hora de conferir as contas (uma vez por dia), e só
-- então chama o app com o segredo que a 0006 criou. Sem a hora gravada, chama uma vez e o app grava.
begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- sem o segredo, ou sem poder ler os lembretes, o relógio bateria todo minuto sem avisar ninguém: melhor não instalar
do $$
begin
  if not exists (select 1 from poupi.app_meta where key = 'reminders_clock' and length(value ->> 'token') >= 32) then
    raise exception 'Falta o segredo do relógio em poupi.app_meta: rode a migração 0006 antes.';
  end if;
  perform 1 from poupi.reminders limit 1;
end
$$;

select cron.schedule('poupi-lembretes', '* * * * *', $$
  select net.http_post(
    url := 'https://meupoupi.vercel.app/api/cron/reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select value ->> 'token' from poupi.app_meta where key = 'reminders_clock')),
    body := '{}'::jsonb,
    timeout_milliseconds := 28000
  )
  where exists (select 1 from poupi.reminders where ring_at <= now() and hold is null and done_at is null)
    or coalesce((select (value ->> 'next_at')::timestamptz from poupi.app_meta where key = 'bill_notices'), '-infinity') <= now()
$$);

-- o histórico do pg_cron cresce uma linha por minuto
select cron.schedule('poupi-lembretes-limpeza', '17 6 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);

commit;

-- Desligar: select cron.unschedule('poupi-lembretes'); select cron.unschedule('poupi-lembretes-limpeza');
