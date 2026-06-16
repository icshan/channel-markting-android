create table system_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into system_settings (key, value)
values (
  'public_settings',
  '{
    "globalStopSending": false,
    "apkUpdate": {
      "latestVersionCode": 1,
      "latestVersionName": "0.1.0",
      "downloadUrl": "",
      "releaseNotes": "",
      "forceUpdate": false,
      "minSupportedVersionCode": 1
    }
  }'::jsonb
)
on conflict (key) do nothing;
