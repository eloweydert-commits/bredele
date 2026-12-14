-- Le carnet des Bredele — schéma Supabase
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis « Run ».
-- Chaque famille a son « foyer » (son carnet). Seuls ses membres voient et modifient ses données.

-- 1. Profils : le prénom affiché à côté de ce que chacun a fait
create table if not exists public.profils (
  user_id uuid primary key references auth.users (id) on delete cascade,
  prenom text not null check (char_length(prenom) between 1 and 40),
  cree_le timestamptz not null default now()
);

-- 2. Foyers (un carnet par famille) et leurs membres
create table if not exists public.foyers (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(nom) between 1 and 60),
  cree_par uuid not null references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now()
);

create table if not exists public.membres (
  foyer_id uuid not null references public.foyers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'membre' check (role in ('proprio', 'membre')),
  arrive_le timestamptz not null default now(),
  primary key (foyer_id, user_id)
);
create index if not exists membres_user_idx on public.membres (user_id);

-- 3. Invitations : un lien à envoyer à la famille
create table if not exists public.invitations (
  code text primary key,
  foyer_id uuid not null references public.foyers (id) on delete cascade,
  cree_par uuid not null references auth.users (id) on delete cascade,
  expire_le timestamptz not null default now() + interval '30 days'
);

-- 4. Les données du carnet (choix, suivi, commentaires, recettes ajoutées, boîtes…)
--    Une ligne par « document », repéré par un chemin (ex. annees/2026/choix/spitzbuben).
create table if not exists public.docs (
  foyer_id uuid not null references public.foyers (id) on delete cascade,
  path text not null check (char_length(path) between 1 and 300),
  data jsonb not null default '{}'::jsonb,
  maj_le timestamptz not null default now(),
  maj_par uuid references auth.users (id) on delete set null,
  primary key (foyer_id, path)
);

-- ---------- Fonctions utilitaires ----------
create or replace function public.est_membre(f uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from membres where foyer_id = f and user_id = auth.uid());
$$;

create or replace function public.est_proprio(f uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from membres where foyer_id = f and user_id = auth.uid() and role = 'proprio');
$$;

create or replace function public.partage_un_foyer(u uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from membres a join membres b on a.foyer_id = b.foyer_id
    where a.user_id = auth.uid() and b.user_id = u
  );
$$;

-- Créer son carnet (on en devient le propriétaire)
create or replace function public.creer_foyer(nom_foyer text)
returns uuid language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  insert into foyers (nom, cree_par) values (left(trim(nom_foyer), 60), auth.uid()) returning id into f;
  insert into membres (foyer_id, user_id, role) values (f, auth.uid(), 'proprio');
  return f;
end $$;

-- Fabriquer un lien d'invitation (tout membre peut inviter)
create or replace function public.creer_invitation(f uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not est_membre(f) then raise exception 'Pas membre de ce carnet'; end if;
  c := replace(gen_random_uuid()::text, '-', '');
  insert into invitations (code, foyer_id, cree_par) values (c, f, auth.uid());
  return c;
end $$;

-- Rejoindre un carnet avec un lien d'invitation
create or replace function public.rejoindre_foyer(code_invit text)
returns uuid language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select foyer_id into f from invitations where code = code_invit and expire_le > now();
  if f is null then raise exception 'Invitation inconnue ou expirée'; end if;
  insert into membres (foyer_id, user_id, role) values (f, auth.uid(), 'membre')
  on conflict (foyer_id, user_id) do nothing;
  return f;
end $$;

-- Quitter un carnet (le propriétaire ne peut pas partir s'il est le seul propriétaire)
create or replace function public.quitter_foyer(f uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if est_proprio(f) and (select count(*) from membres where foyer_id = f and role = 'proprio') = 1
     and (select count(*) from membres where foyer_id = f) > 1 then
    raise exception 'Donnez d''abord le rôle de propriétaire à quelqu''un d''autre';
  end if;
  delete from membres where foyer_id = f and user_id = auth.uid();
  delete from foyers where id = f and not exists (select 1 from membres where foyer_id = f);
end $$;

revoke all on function public.creer_foyer(text), public.creer_invitation(uuid), public.rejoindre_foyer(text), public.quitter_foyer(uuid) from public, anon;
grant execute on function public.creer_foyer(text), public.creer_invitation(uuid), public.rejoindre_foyer(text), public.quitter_foyer(uuid) to authenticated;
grant execute on function public.est_membre(uuid), public.est_proprio(uuid), public.partage_un_foyer(uuid) to authenticated;

-- ---------- Droits sur les tables ----------
-- Les projets Supabase récents ne donnent plus ces droits automatiquement.
-- Les règles RLS ci-dessous décident ensuite de ce que chacun voit vraiment.
grant usage on schema public to authenticated;
grant select, insert, update on public.profils to authenticated;
grant select, update on public.foyers to authenticated;
grant select, delete on public.membres to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
revoke all on public.invitations from anon, authenticated;

-- ---------- Règles d'accès (RLS) ----------
alter table public.profils enable row level security;
alter table public.foyers enable row level security;
alter table public.membres enable row level security;
alter table public.invitations enable row level security;
alter table public.docs enable row level security;

drop policy if exists profils_lire on public.profils;
create policy profils_lire on public.profils for select to authenticated
  using (user_id = auth.uid() or public.partage_un_foyer(user_id));
drop policy if exists profils_creer on public.profils;
create policy profils_creer on public.profils for insert to authenticated with check (user_id = auth.uid());
drop policy if exists profils_modifier on public.profils;
create policy profils_modifier on public.profils for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists foyers_lire on public.foyers;
create policy foyers_lire on public.foyers for select to authenticated using (public.est_membre(id));
drop policy if exists foyers_renommer on public.foyers;
create policy foyers_renommer on public.foyers for update to authenticated using (public.est_proprio(id)) with check (public.est_proprio(id));

drop policy if exists membres_lire on public.membres;
create policy membres_lire on public.membres for select to authenticated using (public.est_membre(foyer_id));
drop policy if exists membres_retirer on public.membres;
create policy membres_retirer on public.membres for delete to authenticated using (public.est_proprio(foyer_id) and user_id <> auth.uid());

-- invitations : aucune lecture directe, tout passe par les fonctions ci-dessus

drop policy if exists docs_lire on public.docs;
create policy docs_lire on public.docs for select to authenticated using (public.est_membre(foyer_id));
drop policy if exists docs_creer on public.docs;
create policy docs_creer on public.docs for insert to authenticated with check (public.est_membre(foyer_id));
drop policy if exists docs_modifier on public.docs;
create policy docs_modifier on public.docs for update to authenticated using (public.est_membre(foyer_id)) with check (public.est_membre(foyer_id));
drop policy if exists docs_supprimer on public.docs;
create policy docs_supprimer on public.docs for delete to authenticated using (public.est_membre(foyer_id));

-- Mise à jour automatique de la date et de l'auteur
create or replace function public.docs_maj()
returns trigger language plpgsql as $$
begin new.maj_le := now(); new.maj_par := auth.uid(); return new; end $$;
drop trigger if exists docs_maj on public.docs;
create trigger docs_maj before insert or update on public.docs for each row execute function public.docs_maj();

-- Temps réel : chacun voit les cases cochées par les autres sans recharger
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- ---------- Photos (Storage) ----------
-- Dossier privé « photos », rangé par carnet : <foyer_id>/<fichier>.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists photos_lire on storage.objects;
create policy photos_lire on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.est_membre(((storage.foldername(name))[1])::uuid));
drop policy if exists photos_ajouter on storage.objects;
create policy photos_ajouter on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.est_membre(((storage.foldername(name))[1])::uuid));
drop policy if exists photos_supprimer on storage.objects;
create policy photos_supprimer on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.est_membre(((storage.foldername(name))[1])::uuid));
