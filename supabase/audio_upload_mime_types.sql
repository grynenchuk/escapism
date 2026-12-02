begin;

-- Audio upload support for posts and literary community walls.
alter table public.esc_public_posts
  drop constraint if exists esc_public_post_attachment_valid;
alter table public.esc_public_posts
  add constraint esc_public_post_attachment_valid check (
    (attachment_path is null and attachment_name is null and attachment_mime is null and attachment_size is null)
    or (
      attachment_path is not null
      and length(attachment_path) between 1 and 200
      and attachment_path like (user_id::text || '/%')
      and attachment_name is not null
      and char_length(attachment_name) between 1 and 160
      and attachment_mime in (
        'application/pdf','text/plain','audio/mpeg','audio/mp4','audio/aac','audio/ogg',
        'audio/wav','audio/x-wav','audio/flac','audio/aiff','audio/x-caf','audio/amr',
        'audio/3gpp','audio/webm','video/mp4','video/webm'
      )
      and attachment_size between 1 and 10485760
    )
  );

alter table public.esc_lit_group_posts
  drop constraint if exists lit_attachment_valid;
alter table public.esc_lit_group_posts
  add constraint lit_attachment_valid check (
    (attachment_path is null and attachment_name is null and attachment_mime is null and attachment_size is null)
    or (
      attachment_path is not null
      and length(attachment_path) between 1 and 200
      and attachment_path like (author_id::text || '/' || community_id::text || '/%')
      and attachment_name is not null
      and char_length(attachment_name) between 1 and 160
      and attachment_mime in (
        'application/pdf','text/plain','audio/mpeg','audio/mp4','audio/aac','audio/ogg',
        'audio/wav','audio/x-wav','audio/flac','audio/aiff','audio/x-caf','audio/amr',
        'audio/3gpp','audio/webm','video/mp4','video/webm'
      )
      and attachment_size between 1 and 10485760
    )
  );

update storage.buckets
set allowed_mime_types = array[
  'application/pdf','text/plain','audio/mpeg','audio/mp4','audio/aac','audio/ogg',
  'audio/wav','audio/x-wav','audio/flac','audio/aiff','audio/x-caf','audio/amr',
  'audio/3gpp','audio/webm','video/mp4','video/webm'
]
where id in ('esc-post-files','esc-community-files');

commit;
