<a href="https://burner.rar.md/"><picture><source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/rar-file/burner/main/assets/banner-phone.svg"><img src="https://raw.githubusercontent.com/rar-file/burner/main/assets/banner.svg" alt="burner. Fills in signup forms with a made-up person, a different one for every website." width="100%"></picture></a>

burner is a Chrome extension. When a page wants you to make an account, it offers you a made-up person and fills in the whole form. Every website gets its own person, and you get the same one back every time you return.

**[Try it at burner.rar.md](https://burner.rar.md/)**

![burner offering a made-up person on a signup page](https://raw.githubusercontent.com/rar-file/burner/main/assets/offer.png)

## Install

1. [Download the zip](https://github.com/rar-file/burner/archive/refs/heads/main.zip) and unzip it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Press **Load unpacked** and pick the `extension` folder.
4. Pin burner, then open any signup page.

You can also click the toolbar icon, right-click and pick **Fill with Burner**, or press `Alt+Shift+B`.

## What it does

- **Fills in everything:** name, email, username, password, phone, birthday, gender, address, company and job. It never ticks a box for you, so the terms are still yours to agree to.
- **Remembers without a list:** each person is worked out from the website's name and a secret code on your computer. Copy that code to another computer and everyone comes with you.
- **Lets you change anything:** edit any detail and it sticks for that website, or write a whole person yourself and save them.
- **Knows 17 countries:** names, phone numbers and addresses for the US, UK, Germany, France, Spain, Italy, Japan, India, Brazil and more.

<p>
  <img src="https://raw.githubusercontent.com/rar-file/burner/main/assets/popup.png" alt="The person burner made for this website" width="49%">
  <img src="https://raw.githubusercontent.com/rar-file/burner/main/assets/popup-sites.png" alt="Every website you filled in, and the address it got" width="49%">
</p>

## Three kinds of email

| | What the website sees | Mail reaches you | Shows who leaked it |
|---|---|---|---|
| **Made up** | `daryl.abbott65@yahoo.com` | No | No |
| **Your email with a tag** | `you+freeshoes.k3f@gmail.com` | Yes | Yes |
| **Your own domain** | `freeshoes.k3f@mydomain.com` | Yes | Yes, and it hides your real address |

Made-up addresses look real, so never write to one yourself. By chance it could belong to somebody.

## Good to know

- **It asks to see every website.** It has to, or it couldn't spot a signup form. Nothing leaves your computer: there is no account, no server and no tracking. You can turn the offers off in Settings.
- **It isn't a password manager.** It won't warn you about leaks or change old passwords. Use it for accounts you don't care about.

## Working on it

```
node test/generator.test.mjs                   # the people it makes
python3 test/e2e.py                            # loads the extension in Chromium and fills in a real form
python3 tools/build_data.py [path-to-phoney]   # rebuilds the names from phoney
```

- `extension/lib/generator.js` makes the people. The order it picks things in must not change, or everyone's people change. Give new fields their own stream.
- `site/` is burner.rar.md. `site/generator.js` and `site/personas.json` are copies of the extension's, so copy them again if you change either.
- The names and phone formats come from [phoney](https://github.com/rar-file/phoney). Addresses are in `tools/address_data.py`.

MIT licence.
