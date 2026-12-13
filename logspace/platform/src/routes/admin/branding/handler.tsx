// The site's branding, at /admin/branding: its title, URL, introduction, and images.
import { Effect } from 'effect'
import { HttpRouter } from 'effect/http'

import { SiteConfigCommands } from '../../../data/site/commands.ts'
import { SiteConfigQueries } from '../../../data/site/queries.ts'
import {
  isSiteConfigured,
  SITE_IMAGE_KINDS,
  type SiteConfigIssue,
  type SiteImageKind,
  type SiteText,
} from '../../../data/site/site.ts'
import { readForm } from '../../../lib/http/forms.ts'
import { requestUrl } from '../../../lib/http/pages.ts'
import { redirect } from '../../../lib/http/responses.ts'
import { AdminAuth } from '../../../lib/http/admin-session.ts'
import { urls } from '../../../lib/urls.ts'
import { adminOnly, adminPage } from '../admin.tsx'
import { BRANDING_PAGE_STYLES, BrandingPage } from './page.tsx'

const brandingPage = (props: {
  values: SiteText
  issues?: readonly SiteConfigIssue[] | undefined
  saved?: boolean | undefined
}) =>
  Effect.gen(function* () {
    let saved = yield* (yield* SiteConfigQueries).saved
    return yield* adminPage(
      'Branding',
      <BrandingPage {...props} images={saved} unconfigured={!isSiteConfigured(saved)} />,
      { styles: BRANDING_PAGE_STYLES, status: props.issues ? 400 : 200 },
    )
  })

const showBranding = adminOnly((session) =>
  Effect.gen(function* () {
    let auth = yield* AdminAuth
    let saved = yield* (yield* SiteConfigQueries).saved
    let values: SiteText = {
      siteTitle: saved.siteTitle ?? '',
      // Most likely where the site is being set up. Behind the proxy (TRUST_PROXY), the
      // request's origin is the public one.
      siteUrl: saved.siteUrl ?? (yield* requestUrl).origin,
      siteDescription: saved.siteDescription ?? '',
      heroHeading: saved.heroHeading,
      heroSubheading: saved.heroSubheading,
      aboutEnabled: saved.aboutEnabled,
      aboutText: saved.aboutText,
      bannerImageAlt: saved.bannerImageAlt,
    }
    let response = yield* brandingPage({ values, saved: session.flash === 'configSaved' })
    // The note that the settings were saved is shown once.
    let { flash, ...read } = session
    return flash ? auth.saveSession(response, read) : response
  }),
)

const saveBranding = adminOnly((session) =>
  Effect.gen(function* () {
    let form = yield* readForm()
    let values = readConfigForm(form)
    let uploads: Partial<Record<SiteImageKind, File>> = {}
    let removals: SiteImageKind[] = []
    for (let kind of SITE_IMAGE_KINDS) {
      let upload = form.get(kind)
      // A file input left empty sends an empty file.
      if (typeof upload !== 'string' && upload !== null && upload.size > 0) uploads[kind] = upload
      else if (form.get(`${kind}Remove`) !== null) removals.push(kind)
    }
    return yield* (yield* SiteConfigCommands).update(values, uploads, removals).pipe(
      Effect.flatMap(() =>
        Effect.map(AdminAuth, (auth) =>
          auth.saveSession(redirect(urls.admin.branding(), 303), {
            ...session,
            flash: 'configSaved',
          }),
        ),
      ),
      Effect.catchTag('SiteConfigRejected', (rejected) =>
        brandingPage({ values, issues: rejected.issues }),
      ),
    )
  }),
)

// Only the About page keeps line breaks.
function readConfigForm(form: FormData): SiteText {
  let about = form.get('aboutText')
  let text = (name: keyof SiteText) => {
    let value = form.get(name)
    return typeof value === 'string' ? value.replace(/\s*[\r\n]+\s*/g, ' ').trim() : ''
  }
  return {
    siteTitle: text('siteTitle'),
    siteUrl: text('siteUrl').replace(/\/+$/, ''),
    siteDescription: text('siteDescription'),
    heroHeading: text('heroHeading'),
    heroSubheading: text('heroSubheading'),
    aboutEnabled: form.get('aboutEnabled') === 'on' ? 'on' : '',
    aboutText: typeof about === 'string' ? about.trim().replaceAll('\r\n', '\n') : '',
    bannerImageAlt: text('bannerImageAlt'),
  }
}

export const BrandingRoutes = HttpRouter.addAll([
  HttpRouter.route('GET', '/admin/branding', showBranding),
  HttpRouter.route('POST', '/admin/branding', saveBranding),
])
