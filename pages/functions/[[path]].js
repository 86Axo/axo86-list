/** Everything that is not a file goes to the Worker, with its address unchanged. */
export const onRequest = ({ request, env }) => env.SITE.fetch(request);
