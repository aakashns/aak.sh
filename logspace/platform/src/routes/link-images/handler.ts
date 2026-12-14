// The images of link previews, saved from the linked sites.
import { Effect } from 'effect'
import { HttpRouter } from 'effect/http'

import { LinkPreviews } from '../../data/link-previews/link-previews.ts'
import { fallbackImage } from '../../lib/images.ts'
import { mediaKeys } from '../../lib/media-storage.ts'
import { param } from '../../lib/http/pages.ts'
import { fileResponse, IMMUTABLE, notFound, needsWebpFallback } from '../../lib/http/responses.ts'

// A link preview's image, whose URL has a hash of it.
const linkImage = Effect.gen(function* () {
  let name = yield* param('file')
  let file = yield* (yield* LinkPreviews).image(name)
  if (file && (yield* needsWebpFallback)) {
    file = yield* fallbackImage(file, mediaKeys.linkImage(name.replace(/\.webp$/, '.jpg')), 'jpeg')
  }
  return file ? yield* fileResponse(file, IMMUTABLE, 'Accept') : notFound()
})

export const LinkImageRoutes = HttpRouter.addAll([
  HttpRouter.route('GET', '/link-images/:file', linkImage),
])
