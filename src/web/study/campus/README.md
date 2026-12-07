# AITU floor map source

The passive SVG floor plans are derived from [Yuujiso/aitumap](https://github.com/Yuujiso/aitumap),
MIT © 2023 Yuujiso, revision `028869ba9f6b03627d7bef64511491101adf2ace`.
The complete license is shipped at `/licenses/aitumap-MIT.txt`.

`generate-assets.mjs` fetches only the pinned upstream iOS floor plans and shared
geometry, verifies their Git blob digests, and parses JSX as data. It never
executes upstream code. Its strict allowlist retains only passive geometry and
text, removes non-room IDs and search attributes, and adds `data-room-id` to
room groups. Scripts, styles, event handlers, links, embedded HTML, external
resources, and all unrecognized syntax/attributes fail generation.

Run `node src/web/study/campus/generate-assets.mjs` from the repository root to
reproduce the three assets and `rooms.json`. The existing Rolldown development
dependency provides the parser. No map packages or external runtime requests
are needed. DayPact's CSS supplies the map colors and typography.

The floor plans describe the source revision, not a live university feed.
`C1.2.221K` in a timetable corresponds by block and number to source room
`C1.2.221P`; the UI must show the differing source label. Other room aliases
such as `C1.2.123 Huawei` and `C1.1.240 Apple` match a unique block/number only.
Missing or ambiguous rooms must not receive a guessed highlight. Floor is the
first digit of the three-digit room number; the preceding digit is the block.
