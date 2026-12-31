# @odux/runtime

The snippet a customer installs: it draws odux's guides on their page.

So far it holds the loader a customer's script tag loads, the host, the player that starts the flows that are for this page and this user and plays their steps in order, the six kinds of step a flow has (the tooltip, the modal, the beacon, the banner, the checklist and the resource centre) and the check that refuses a flow it can't play. Nothing yet says how often a flow shows.

## Installing it: one script tag

```html
<script async src="https://flows.odux.app/loader.js" data-odux-key="<install key>"></script>
```

The tag loads the loader, which is all a page pays where its user has no guide to see: about 1.3 kB gzipped, and one request.

- **It asks odux's API for the page's flows, and loads the runtime only where one could play.** The runtime is the engine and everything that draws, about 30 kB gzipped. A page whose answer holds no flow loads none of it, and neither does a page whose user has ended every flow in the answer, by completing or closing it: an ended flow never starts again, so a user who has seen the product tour pays for no runtime from then on. Which of the rest starts, and when, takes the engine to say, so one flow not ended loads it.
- **The tag gives the install key,** and nothing happens without one. The API is asked on the host the loader came from, `flows.odux.app`, so a customer's Content Security Policy names one host: in `script-src` for the two files and in `connect-src` for the request. No hostname is built into the loader: one served from a customer's own site asks there. `data-odux-api="https://…"` gives another address, for a customer who serves the API from their own site.
- **The runtime's file is held to its hash.** The loader names the one file it loads and carries that file's integrity hash, so the browser runs the file only if its bytes are the ones the loader was built with. The file's name holds its hash too, so a release never changes a file that was served: it serves another. A customer who pins the loader with an integrity hash of their own has pinned everything it loads.
- **A pinned loader has an address of its own.** `loader.js` is always the newest loader. Each one is also served as `loader.<the start of its hash>.js`, for good, and that is the address a pinned tag names, with `integrity="sha384-…"` and `crossorigin="anonymous"`. Every later release leaves that file, and the runtime's file it names, as they are.
- **It tells the API which engine would play the answer:** the version of the capture rules that engine reads (`&capture=30`), so that the API puts first the fingerprint made for it, and the engine's own version (`&engine=0.10.0`). Both come after the install key and the highest `schemaVersion` it plays.
- **It asks again while the page stays open,** fifty seconds after each answer. So a flow published, changed or taken down is on a page that was already open within a minute, with no page load, and a page that loaded no runtime loads it for the first flow that could play. A page in the background asks when it is next looked at. Each request that fails doubles the wait, up to an hour, and the API can name another wait with its answer (`again`, from ten seconds to an hour).
- **A snippet pasted twice starts once:** one request at a time, one runtime, one host.
- **Nothing inline, nothing evaluated.** Where a policy allows scripts by nonce, the runtime's tag carries the loader's.
- **An older browser gets nothing, and the page no error.** The loader first checks that the browser is one the runtime runs in, and where it isn't it asks nothing and loads nothing ([Browsers](#browsers)).
- **Nothing is thrown into the page,** and nothing waits on it: the tag is `async`, and so is the runtime's.

`load` in `src/loader/loader.ts` is the loader, and `start` in `src/start.ts` is what the runtime's file runs: it plays the flows the loader was given, then each list the loader is given after that, and asks nothing itself. `buildSnippet()` in `snippet/build.ts` builds the two files, `loader.js` and `runtime.<hash>.js`, and gives each one's integrity hash. Whoever serves them serves both with `Access-Control-Allow-Origin`: a browser checks a file from another origin against its hash only then. Nothing serves them to customers yet.

## The host

`mountHost(document)` adds one element to the page, `<odux-root>`, with a Shadow DOM root where all of odux's UI is drawn:

- **The page's CSS doesn't change what is drawn there.** A reset on every element, a forced font, a rule that hides custom elements until they are defined: none of them reaches into the root, and the host puts every property it would inherit back to its initial value.
- **odux's CSS doesn't reach the page.** Its styles belong to the root alone, and the host is out of the page's flow, so nothing of the page moves when it arrives.
- **It runs under a strict Content Security Policy.** No `eval`, no inline script, and no `<style>` element or `style` attribute: the styles are a stylesheet made in script and adopted by the root, which a policy without `unsafe-inline` allows.

## Getting the page's flows

The loader asks with `answerFor(window, { key, api })`, which resolves to `{ flows, from, ahead }`: the API's flows for the page's install key as they came, whether the API gave them to this page (`api`) or an earlier answer left them in the browser (`kept`), and how far the API's clock was ahead of the device's, where the API gave its time. `loadFlows` is the same with the flows this runtime can't play left out, for a page that bundles the runtime and has no loader: `loadFlows(window, { key })` asks `https://flows.odux.app`, and `api` gives another address, for a customer who serves the API from their own site.

- **The API is asked every time, and what it answers plays.** A flow taken down or changed is gone or changed on the user's next page load, and within a minute on a page that stays open. The request is a plain GET, `/v1/flows?key=…&schema=…&capture=…`, with the highest `schemaVersion` this runtime understands and the version of the capture rules its engine reads, and no cookie goes with it. The loader adds the version of its engine, `&engine=…`.
- **A request says which flows the page has, and is sent none where they are still the ones.** The API names each list it sends (`version`), the name is kept with the flows, and the next request says it (`&have=…`). An answer with that name and no flows means the kept flows are the answer: nothing is sent or written again, on a page load or a minute later.
- **A request is given five seconds.** One that hasn't answered by then counts as one that failed, so a network that swallows a request holds a guide back five seconds and not minutes.
- **While the API can't be asked, the last answer plays.** Offline, behind an extension that blocks the request, or when what comes back isn't the API's list, the flows its last answer left in the site's storage play, however old. With none kept there are none to play.
- **Nothing is thrown into the page,** whatever the request or the storage does. Where the browser refuses storage, or has no room, the flows play from the API's answer and nothing is kept.
- **The API's time comes with its answer,** and a flow's start and stop dates are held to it: the device's clock, put right by how far the API's was ahead when it answered. The difference is kept with the flows, for while the API can't be asked.
- **The flows are kept under the install key,** one answer at a time. A page whose key changes, as a developer's localhost does between staging's and production's, never plays the other's.
- **A flow this runtime can't play is left out whole,** fetched or kept.

`api` is the API's address up to its paths, with no slash at the end: odux's, or the customer's own where they serve the API under their domain. `store` takes another place to keep the flows, and `null` keeps them nowhere.

## Playing a flow

`play(host, flows)` plays the user's guide on the page: one flow, one step at a time, in the flow's order.

- **A step moves on in the way the flow says,** and in no other. By its button, "Next", or "Done" on the last step. Or, where a tooltip or a beacon says `advance: "target_click"`, by a click on the step's own element, which the page still gets: the step that says "open your invoices" moves on when the user opens them, and has no button.
- **Every step can be ended.** Each has a cross, and Escape ends it too while keyboard focus is in a tooltip or on a modal. In a beacon's hint Escape hides the hint, as it does without a guide. The guide stops there, which dismisses it: no later step shows.
- **A guide its user has ended never starts by itself for them again,** whether they dismissed it or completed it by moving on from its last step: not in that tab, not in another, and not on a later visit. A user who closes a guide doesn't get it back the next day. They find it again only where its author listed it, in a checklist or a resource centre: see below.
- **Only one step is on the page.** The step before is taken off, and its search for its element stopped, before the next shows. When the guide ends nothing of it is left: no element, no observer, no timer, no listener.
- **It carries on across pages.** The user's place is kept in the tab's session storage, written before the click that moved the guide on reaches the page, so the page a link loads carries on at the same step. Where a router changes the page without a load, the next step shows as soon as its element is there.
- **A step whose element isn't on the page waits for it** and shows nothing meanwhile, for as long as it takes: the guide never skips the step, never ends over it, and never scrolls the page to find it. `onTimedOut` hears when a step has waited its whole `wait` out, once for each wait that ran out.
- **A step whose element the user can't see waits the same way.** Nothing is drawn while a dialog is over the element, its section is collapsed or its list has scrolled it away, and the step is back in the frame it can be seen again. Covered in part, it shows. `onHidden` hears, with `covered` or `clipped`, when the element has been hidden its whole `wait`, and never of one the user scrolled away from. `src/ui/hidden.ts` says what counts.
- **It takes the page's flows again while it plays.** `player.update(flows)` is given the flows as the API has them now. One that is the same as it was stays as it is drawn. One that changed is drawn again at the step its user is on, or at its first where that step has left it. One that is gone is taken off the page and isn't ended: published again, it carries on where its user was.
- **One guide plays at a time.** The one the user is in the middle of carries on. Otherwise the first of `flows` starts that the user hasn't ended and whose rules all hold, and the rest wait for another page. A flow that holds anything this runtime doesn't know is left out whole. A flow that plays alongside the others takes no turn, and one that plays on request starts only when picked from a checklist or a resource centre: see below.
- **A step is played by its fingerprint made on the web,** wherever the step holds it: its `target`, or the first of its `alternates` that was. A step captured only in a mobile app is left out, and the guide goes from the step before it to the step after. A flow whose steps with an element are all an app's isn't played at all.
- **A flow's steps are found by the weights and thresholds the flow delivers** (`engine`), where it delivers any: in place of the ones `play` was given, and of the engine's own. A value the engine can't use changes nothing.
- **Keyboard focus follows the guide** from a step to the next when the user pressed a button of the guide, and stays where it is when they clicked the page.
- **The buttons' words are the caller's:** `labels: { next, done, close, completed, newTab }`, in English where left out. The last two are what a screen reader hears a checklist's tick called, and what it hears after a resource centre's line that opens a page.

The place is kept for the tab only: a link that opens a new tab starts there from what that tab has kept, which is nothing. `store` takes another place to keep it, and `null` keeps it nowhere.

## Beside the guide: hotspots, banners and announcements

Three things tell a user something without walking them through steps. Each is a flow, played by `play` with the rest:

- **A hotspot** is a flow of one beacon step that says `plays: "alongside"`: a marker that stays on its element until its user has read its hint and closed it.
- **A banner** is a flow of one banner step, usually alongside too: a bar along an edge of the window.
- **An announcement pop-up** is a flow of one modal step. It takes its turn with the guides, so it never opens over a tour.

A flow that plays alongside takes no turn:

- **It is on the page whenever its rules hold,** whatever else is playing: beside a guide, beside another of its kind, and on the page where a guide has just ended. Nothing waits for it.
- **It goes when its rules stop holding, and is back when they hold again,** at the step it was at. A banner for the billing page doesn't follow its user to the others. A guide's rules say only where it starts.
- **It is ended as a guide is,** by its cross, by Escape, or by moving on from its last step, and then never shows to that user again.
- **`player.beside`** says which are playing and at which step. `player.at` and `onChange` are the guide's.

## Who a flow is for

A flow's `targeting` rules say where it starts and for whom. All of them must hold, and a flow with none is for everyone, everywhere.

- **A route rule** holds on a page its pattern matches: `/invoices`, `/settings/*`, `/admin.php?page=billing`, `/app/#/settings/billing`. The pattern is in the syntax of a step's own route, and is held against the page as a step's is.
- **A user attribute rule** compares what the app says of its signed-in user. `equals` holds when the app passed the attribute with that value, of the same type and case, and `not_equals` when it passed it with any other. Neither holds for an attribute the app never passed.
- **A flow completion rule** holds once the user has completed another flow, or until they have. Moving on from a flow's last step completes it. Ending it with its cross does not.
- **A flow dismissal rule** holds once the user has dismissed another flow, with its cross or Escape, or until they have: a reminder for those who closed the tour. A completed flow was not dismissed.
- **A schedule rule** holds from one moment until another: a guide for a sale, which goes live and comes down by itself. Either date can be left out. Each is one moment for every user, written with its offset from UTC, and held to the API's clock, so a laptop whose clock is a day ahead doesn't start it a day early. A moment written any other way fails the rule.
- **The rules are held again when what they read changes:** the page's address, with or without a page load, what the app says of its user, and the time, when a flow's next date comes. A flow for the settings starts when the user gets there, and a launch's guide on the page its user has had open since the morning.
- **They decide whether a guide starts.** One that has started plays to its end, wherever its steps are. A flow that plays alongside the others is on the page only while they hold.
- **A flow can read an attribute from the page** (`shownAttributes`), for an app whose developer passes none: it names the element that shows the plan, and the text there is the plan, for that flow's rules and for its steps' labels. The page's words stand in for what the app passes under the same name, found or not, since the rules were written against them. They are read again whenever the element or its text changes, and stay in the page: nothing read is stored or sent, and `onShown` hears what the engine says of the element, never its text.
- **`player.heldBack` says why a flow isn't showing:** each flow a rule keeps from starting, with the first of its rules that fails, whether its attribute is missing (the app never passed it, or the page the flow reads it from doesn't show it), and for a schedule whether its start is still to come or its stop has passed.

**The app says who its user is** with one line of its own code, wherever it knows:

```js
(window.odux ||= []).push(["identify", { name: "Dana Kim", plan: "pro", seats: 5 }]);
```

The line is the same before the snippet has loaded and after, and an app that signs a user in with no page load runs it again. `takeCalls(window, { identify })` is what the snippet takes it with, and `player.identify(user)` what it hands it to. What the app passes is taken whole each time, so `{}` says nobody is signed in. An attribute is text, a number, or true or false. The ones that are text are also what a step's label may be made of: a step on the account menu is looked for under the viewer's own name.

**The flows a user has ended are kept in the browser,** in the site's `localStorage` under `odux:ended`: the ids of the ones they completed and of the ones they dismissed, and nothing of the user. So an ended flow stays ended in every tab and on a later visit, and not on another device or once the browser's site data is cleared. Nothing of it is sent anywhere. `ended` takes another place to keep them, and `null` keeps them nowhere: a flow ended there is ended for its tab alone, and is known as completed or dismissed until the page is left.

## The tooltip

`showTooltip(host, step)` shows a tooltip step of a flow: it finds the step's element with `@odux/engine-web`, draws the tooltip beside it, and keeps it there until `remove()` is called.

- **It stays beside its element.** Where the element is gets read before every paint, so the tooltip is beside it in the same frame after a scroll of the page or of a list inside it, a resize, a banner opening above or a panel sliding in.
- **It stays inside the window.** It goes on the side the step asks for, on another side where that one has no room, and its arrow keeps pointing at the element when the tooltip has to move off centre. A step that names no side goes below.
- **It shows only on the right element, and only where the user can see it.** While the engine can't tell which element the step means, nothing is drawn, nor while something covers the element or a box around it clips all of it away. When a framework replaces the element with a new node, the tooltip moves to it.
- **The element is scrolled into view** the first time the step finds it with nothing over it, unless all of it already shows. A page is never scrolled behind the dialog that covers it.
- **A step's title and body are text**, never HTML, so a flow can't put markup into the page.
- **It holds the guide's buttons when it is given them** (`controls`): the one that moves on under its words, and a cross in its corner. With them a screen reader hears a dialog named by the step's title, and the page stays in reach.
- **Its look comes from custom properties** set on the host, `--odux-bg`, `--odux-ink` and the rest in `src/ui/tokens.ts`, which the page's CSS can't change.

Placing it and following its element take 0.8 kB gzipped and no dependency.

## The modal

`showModal(host, step, { onClose, next })` shows a modal step: a box in the middle of the window with the step's title and body, over the page, until the user closes it or `remove()` is called.

- **It is above everything on the page.** It is the browser's own modal dialog, drawn in the top layer: above a header fixed at any `z-index`, and above the page's own dialogs that were open before it.
- **The page is out of reach while it is open.** It takes no click and no key, and gets them back when the modal goes.
- **Keyboard focus moves into it, stays there, and goes back.** Tab and Shift+Tab go round inside the modal, in Safari as in the others, and when it closes focus is where it was.
- **The user closes it** with its close button or Escape. `onClose` hears of it, and what that means for the guide is the caller's to say.
- **Its button moves the guide on** when it is given one (`next`). It sits under the words, is the first stop on Tab, and what a press does is the caller's to say.
- **It fits the window.** 480 pixels wide at most, 16 from the window's edges on a phone, and no taller than the window: a long body scrolls inside it, above the button.

## The beacon

`showBeacon(host, step)` shows a beacon step: a small pulsing marker on the corner of the step's element, which shows the step's title and body when the user asks.

- **It stays on its element,** as a tooltip stays beside its own, and is gone while the engine can't tell which element the step means or the user can't see that element. It is never hidden by its own marker, which lies on the element. It never scrolls the page to itself.
- **It opens on a click, and from the keyboard** with Enter or Space. The same again closes it, and so do Escape and a click anywhere else, both of which the page still gets.
- **Its hint doesn't cover its element.** It opens above the marker, or under the element where there is no room above. It holds the guide's buttons when the beacon is given them.
- **It doesn't pulse for a user who asked their system for less motion,** and stops for everyone once it has been opened.
- **A screen reader hears a button,** named by the step's title, and whether it is open.

## Checklists

A checklist is a flow with a checklist step: a list of the page's guides, each ticked once its user has done it. `play` plays it with the rest.

- **It plays beside the others,** whatever its flow says of playing: it lists guides, and may hold none of them back. Its rules say where it shows and for whom, as a banner's do.
- **Picking an item starts its guide** from its first step, whatever the guide's rules say, and for a user who has ended it before. It takes the turn of a guide on screen, which is put aside as neither completed nor dismissed and starts again when its own rules next hold.
- **A guide completed ticks its item,** whether it was picked from the list or started by itself. A guide dismissed doesn't: closing a guide isn't doing it.
- **Completed counts for good.** A guide closed and later done to its end is completed and no longer dismissed, for the checklist and for another flow's rule. One done and later closed on a second look is still completed.
- **The ticks are the browser's to keep,** where the flows a user has ended are (`odux:ended`): they are there after a reload, on another page and in another tab, and not on another device.
- **A flow that says `plays: "on_request"` never starts by itself,** whatever its rules say: it plays when picked. `player.heldBack` never lists it.
- **A guide picked carries on after a page load** as any guide does, though its user ended it before: the tab keeps which guide was asked for, with its place.
- **An item whose flow isn't among the page's guides is left out,** unless it is ticked: a line that could never be ticked would keep the list from ever being finished.
- **Its user finishes it** with the button the list shows once every line is ticked, which completes its flow, or dismisses it at any time with its cross. Either way it is gone for good.

### The checklist step

`showChecklist(host, step, { lines })` shows a checklist step: a button in the bottom corner of the window, at the end of a line, with the list's title and how many of its lines are done. `lines` gives each line as it stands: its words, whether it is done, and what picking it does.

- **The list opens when the button is pressed,** over the page, with its lines read again, and closes when the button is pressed again, when a line is picked, at a press anywhere else and at Escape. None of those ends it. It starts closed on every page: opening by itself would cover a part of the customer's page that nobody asked to have covered.
- **It moves none of the page,** and takes neither the page nor keyboard focus from the user.
- **It sits above a banner along the bottom of the window,** whichever was drawn first, so neither covers the other.
- **The keyboard reaches its button** after the page's own last control, then, while the list is open, each line, the button that finishes it and its cross. A guide picked with the keyboard has focus on its first step.
- **A screen reader hears** whether the list is open, a region named by its title, how far along it is, and each done line's tick by name.
- **A line that isn't done has a ring, and a done one a tick on a disc:** two shapes, so that neither says it by colour alone.
- **Its words are text,** never HTML, and it fits a window narrower than itself.
- **`refresh()`** draws its lines again, `open()` opens its list as its button does, and `remove()` takes it away.

## The resource centre

A resource centre is a flow with a resource centre step: a "Help" button that opens a list of the page's guides, its checklists and the customer's own help articles. `play` plays it with the rest.

- **It plays beside the others,** as a checklist does. Its rules say where it shows and for whom.
- **Nothing its user does ends it.** It has no cross: it is where they look for help, on every page its rules allow. So a page with one always loads the runtime.
- **An item starts a flow or opens a page.** A flow is a guide, or one that plays beside it, as a checklist does. A page is an address its author gives, in full and over https.
- **It lists a flow only to the users that flow is for:** every rule of the flow has to hold now but the ones on the page's route. Who the user is, what they have completed or dismissed, and the dates are all held. A rule on the route says where a flow starts by itself, and a user who looks here is asking for it on this page.
- **A flow its user has ended is still a line:** this is where they find it again. What a listed flow reads of its user from the page (`shownAttributes`) is read for as long as it is listed.
- **Picking a guide starts it** from its first step, as a checklist's line does.
- **Picking a flow that plays beside the guide puts it on the page,** though its own rules keep it from this page and though its user ended it before, and a checklist opens its list. It stays in that tab, on every page, until its user ends it again. For every rule, and in every other tab, it is as ended as before.
- **An item whose flow the page doesn't have is left out,** and so is the resource centre's own flow. With no line left it isn't drawn.

### The resource centre step

`showResources(host, step, { lines })` shows a resource centre step: a button in the bottom corner of the window that says the step's title. `lines` gives each line as it stands: its words, and what picking it does (`pick`) or the address it opens (`href`).

- **It shares its corner with a checklist's button.** They are in one row, the resource centre's at the window's side, and one list is open at a time.
- **The list opens and closes as a checklist's does,** and starts closed on every page. It moves none of the page and takes neither the page nor keyboard focus.
- **A page opens in a new tab,** which is given no way back to this one and isn't told where its visitor came from (`rel="noopener noreferrer"`). Its line ends in an arrow, which a screen reader hears by name.
- **An address that isn't in full and over https is never made a link:** the line is left out. `refusalOf` refuses a flow that holds one, and this is the second check.
- **The keyboard reaches its button** after a checklist's, then, while the list is open, each line in order. A guide picked with the keyboard has focus on its first step, and a checklist picked that way on its button.
- **Its words are text,** never HTML, and it fits a window narrower than itself.
- **`refresh()`** draws its lines again, and `remove()` takes it away.

## The banner

`showBanner(host, step)` shows a banner step: a bar along the top or the bottom of the window, from one side to the other, with the step's title and body, until `remove()` is called.

- **It lies over the page and moves none of it.** Nothing of the page is pushed down, resized or scrolled when it shows or goes. It covers what the page has at that edge, so the step says which edge (`edge`): the top where it doesn't say.
- **The page stays the user's.** Everything outside the bar takes clicks and keys as before, and keyboard focus stays where the user has it.
- **Its buttons are reached with the keyboard** after the page's own last control: the one that moves on, then its cross. Escape closes it while focus is in it, and is the page's own while it isn't.
- **Two along one edge lie one after the other,** the first at the window's edge.
- **A screen reader hears a region,** named by the step's title.
- **Its words are text,** never HTML, and wrap where the window is narrow.

## A flow's own look

A flow can carry a `theme`, and everything the player draws for it is drawn in that look: `{ colors: { background: "#0f172a", ink: "#f8fafc", accent: "#16a34a" }, font: "Inter", corners: { small: 2 } }`. The page's stylesheets can't reach into the host's shadow root, so this is how a guide is made to match the app it is on. `showTooltip`, `showModal`, `showBeacon` and `showBanner` each take one as `theme`.

- **A theme gives other values to the custom properties** every part is drawn from (`src/ui/tokens.ts`): each colour, the font and three corners. What it leaves out stays odux's own. Nothing is worked out from anything else: a theme that changes `accent` gives `onAccent` too, where the button's words need it.
- **No value is read as CSS.** A colour is taken only as `#rrggbb` or `#rrggbbaa`, a corner only as a number from 0 to 32, and a font only as one name. So a flow can't load a file onto the page or write a rule of its own, and it sets nothing but a guide's look.
- **A value that isn't usable is drawn as odux's own,** and the flow plays: a guide in odux's colours is better than no guide.
- **Each flow keeps its own.** The look is set on what the flow draws, not on the host, so a guide and a banner beside it can differ, and a flow with no theme is drawn in odux's.
- **The font is a name, and odux loads none.** It shows where the page has that font, in front of odux's own stack.
- **It needs no more of a Content Security Policy** than the rest: the values are set through each element's `style` object, which a policy without `unsafe-inline` doesn't refuse.

A theme can also carry CSS of the author's own, as `css`, for what its values don't cover: `{ css: ".tooltip { box-shadow: 0 8px 24px #0f172a59; width: 300px }" }`.

- **It selects by the classes the player draws with:** `.tooltip`, `.title`, `.body`, `.next`, `.close`, `.modal > .sheet`, `.banner`, `.beacon`, `.hint`.
- **It comes after odux's own styles,** so between two rules as specific as each other the author's wins. `.modal > .sheet` beats odux's rule for the sheet, and `.sheet` alone doesn't.
- **It styles only what its own flow draws.** Each rule is kept to that flow's elements, so a banner from another flow isn't restyled, and nothing on the page is, the host included.
- **It loads nothing.** A declaration that names a file to load is left out, as one with `url()` or `image-set()` is, and so is every at-rule but `@media` and `@supports`: no `@import`, `@font-face` or `@keyframes`.
- **What the browser can't read of it is left out,** and the rest applies. CSS that isn't a string, or is longer than 20,000 characters, is no CSS, and the flow plays.
- **It needs no more of a Content Security Policy** either: it goes in as a stylesheet made in script, which a policy without `unsafe-inline` doesn't refuse.

## Refusing a flow

`refusalOf(flow)` says what stops this runtime playing a flow, or `undefined` where nothing does.

A runtime stays installed for years, bundled into a customer's app or pinned to a version, and meets flows published long after it was built. One of those can hold a kind of step, a targeting rule or a value it has never heard of.

- **It refuses the whole flow.** Playing the rest would show a guide with a step missing, and skipping a rule would show it to users it wasn't meant for.
- **It says what it didn't know and where:** `{ at: "steps[3].type", value: "survey" }`.
- **It checks every place the schema allows only named values:** the flow's `schemaVersion`, whether it plays in turn, each targeting rule's type and operator, each step's type, a tooltip's placement, a banner's edge, how a tooltip or a beacon moves on, and how the rows of a step's element are counted. A checklist has to hold its title and, for each item, a flow's id and a label: without them it would be a button that says nothing, or a line that starts nothing. A resource centre has to hold its title and, for each item, its kind, its label, and a flow's id or an address in full and over https: any other address could run as script in the customer's page.
- **A field it doesn't know is ignored,** so a flow can gain optional fields without leaving old runtimes behind.
- **A flow's look is never a reason to refuse it,** nor are the engine's values it delivers: what can't be used there is left out, and the flow plays.
- **It is not a validation.** odux's API validates a flow against the whole schema when it is published. This reads the schema's plain values and no Zod, which is twice the runtime's size budget.

The tests run in Chromium, WebKit and Firefox, on a page served under a strict policy among others. The flow check's run in Node.

It isn't on npm yet.

## Browsers

Safari 16.4, Firefox 101, Chrome 92 and Edge 92, and later. That Safari and that Firefox are the first with stylesheets a root can adopt, which is how the host gets its styles past a strict policy, and that Chrome and Edge the first with `Array.prototype.at`, which the engine calls.

**In an older browser the loader loads nothing.** Before it reads its tag it checks for those two things (`atTheFloor` in `src/loader/floor.ts`), by what the browser has and never by its name. Where one is missing it asks the API nothing, loads nothing and leaves nothing on the page: that user has no guide, and the page no error.

The loader's file is written in the syntax of 2020 for that check's sake, so every browser since Chrome 80, Firefox 74 and Safari 13.1 reads it and gets as far as the check. A browser older than those can't read the file, and says so in its console once.

A request for the flows is given up after five seconds from Chrome and Edge 103, the first with a timer for a request: before that it waits as long as the browser lets it.

## Licence

Source-available under the Business Source License 1.1. It is not open source. See the [LICENSE](../../LICENSE) at the root of the repository.
