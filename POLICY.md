# Set up Environment Links for your organisation

Administrators can install Environment Links and give everyone the same environments, links and Shared links files with Chrome policies. Users don't have to set anything up, and can still add their own links next to yours.

The extension ID in the Chrome Web Store is `ggliopecghngikmibollhhljadddnbic`. A copy built from source has a different ID, shown at `chrome://extensions`; use that one instead.

## 1. Install it

Add this to Chrome's [`ExtensionInstallForcelist`](https://chromeenterprise.google/policies/#ExtensionInstallForcelist) policy:

```
ggliopecghngikmibollhhljadddnbic;https://clients2.google.com/service/update2/crx
```

## 2. Write the settings

The easiest way is to set up the groups you want on the extension's settings page, click **Export to file**, and use that file. Every field is optional:

```json
{
  "openIn": "newForegroundTab",
  "groups": [
    {
      "name": "Payments",
      "variableNames": ["ENVIRONMENT", "DOMAIN"],
      "globals": { "DOMAIN": "example.com" },
      "environments": [
        { "id": "staging", "name": "STAGING", "variables": { "ENVIRONMENT": "staging" } },
        { "id": "production", "name": "PRODUCTION" }
      ],
      "links": [
        {
          "key": "backoffice",
          "template": "backoffice.{{ENVIRONMENT}}.{{DOMAIN}}",
          "overrides": { "production": "backoffice.{{DOMAIN}}" }
        }
      ]
    }
  ],
  "sources": [
    { "repo": "acme/platform-links", "group": "Payments" }
  ]
}
```

| Policy | What it does | What users can do |
| --- | --- | --- |
| `openIn` | Where Enter opens a link: `currentTab`, `newForegroundTab` or `newBackgroundTab` | Nothing: the setting is locked |
| `groups` | Environment groups with their variables, environments and links | Add to a group and override its links and values with their own, but not rename or delete it |
| `sources` | Shared links files on GitHub: `repo`, and optionally `branch`, `path` and `group` | Sync them, but not remove them |

- A group is combined with the user's own group of the same name, if there is one.
- A file goes into the group it names, which is created if needed. Without `group`, it goes into the first group in the policy, or the user's Default group if there are none.
- Leave `openIn` out of an exported file if you don't want to lock it.
- `groupTabs` is ignored. Each user turns tab groups on, because Chrome asks them for permission.

**Don't put passwords or tokens in the policy.** Anyone using the computer can read it at `chrome://policy`.

With `sources`, each user has to click **Sync now** once under **Shared links** and allow access to GitHub. For a private repository they also add their own access token there. Links in `groups` need neither.

## 3. Deploy the settings

The [Chromium guide](https://www.chromium.org/administrators/configuring-policy-for-extensions/) covers every platform. In short:

**Google Admin console.** Under the extension's settings, paste the JSON into **Policy for extensions**, with each policy inside a `Value`:

```json
{
  "openIn": { "Value": "newForegroundTab" },
  "groups": { "Value": [{ "name": "Payments", "links": [] }] }
}
```

**Linux.** Add a file such as `/etc/opt/chrome/policies/managed/environment-links.json` (`/etc/chromium/policies/managed/` for Chromium):

```json
{
  "3rdparty": {
    "extensions": {
      "ggliopecghngikmibollhhljadddnbic": {
        "openIn": "newForegroundTab"
      }
    }
  }
}
```

**Windows.** Set the values under `HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\ggliopecghngikmibollhhljadddnbic\policy`, for example with Group Policy.

**macOS.** Deploy a configuration profile for `com.google.Chrome.extensions.ggliopecghngikmibollhhljadddnbic`.

## 4. Check it

Open `chrome://policy`, click **Reload policies** and look for Environment Links. A value of the wrong type shows an error there and isn't used. In the extension's settings, everything from the policy is marked **Managed**. Changes to the policy apply without restarting Chrome.
