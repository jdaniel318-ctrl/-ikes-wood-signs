-- Run after HARBOR_ACCESS.sql. Listings affect only the PIN-protected staff directory.
-- Application permissions, fleet identities, and role assignments are maintained in Fleet Core.
alter table bf_harbor.listings
  drop constraint listings_art_path_check,
  add constraint listings_art_path_check check (
    art_path ~ '^assets/[a-zA-Z0-9/_-]+[.](jpg|jpeg|png|webp|avif)$'
    or art_path ~ '^fleet-[a-z0-9-]+[.]webp$'
  );

insert into bf_harbor.listings (vessel_id, position, art_path)
select (select v.id from public.fleet_vessels v
        where v.project_id = listed.project_id and v.mission_class = 'independent_business'),
       listed.position, listed.art_path
from (values
  ('beccas-bloom-shop', 4, 'fleet-becca.webp'),
  ('bf-p-fc2816b8254a4845', 5, 'fleet-voyagekeeper.webp'),
  ('mugshot-after-dark', 6, 'fleet-mugs.webp'),
  ('grizzly-bear', 7, 'fleet-grizzly.webp')
) as listed(project_id, position, art_path);
