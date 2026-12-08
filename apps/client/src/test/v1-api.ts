type V1Handler = (method: string, path: string, body: unknown) => unknown;

export function v1Api(handler: V1Handler) {
  return {
    getServerUrl: () => "https://mimorii.test/api",
    apiError: async (response: Response) => new Error(`Request failed with ${response.status}`),
    sessionFetch: async (request: Request) => {
      const url = new URL(request.url);
      const text = request.method === "GET" ? "" : await request.text();
      const result = await handler(
        request.method,
        `${url.pathname.replace(/^.*?\/v1(?=\/)/, "")}${url.search}`,
        text ? JSON.parse(text) : undefined
      );
      return Response.json(result, { status: request.method === "POST" ? 201 : 200 });
    },
  };
}
