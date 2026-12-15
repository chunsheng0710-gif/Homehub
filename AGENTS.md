<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## HOMEHUB architecture
- Listing data lives in src/data and types in src/types; UI never imports src/data/listings directly, only src/lib/listings.ts — so swapping to Lovable Cloud touches one file.
- Prices and area are stored as numbers (TWD, 坪) and formatted only via src/lib/format.ts — keeps data DB-ready.
- UI copy is zh-TW; sample listings always carry isSample and show the 範例物件 badge — required by the owner.
- Authentication uses Lovable Cloud email/password; provider-managed credentials stay outside application tables, member profiles are private, roles live separately in user_roles, and public agent applications remain pending.
- Favorites, contact and other agent dashboard actions remain demo-only and must say they're not yet available.
- Listing detail lives at /property/$id; cards link via a stretched title link so the demo favorite button stays a separate control.
- Extended detail fields are optional and nullable; preserve the original price, areaPing and listedAt search fields so richer detail data cannot change filtering or sorting.
- Detail information uses the shared PropertyInfoSection and formatting helpers; unknown values display as unavailable rather than invented amounts or identities.