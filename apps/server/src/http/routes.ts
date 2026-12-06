// The routes' decorators: a POST answers 200 like a GET, as the server always
// has (NestJS would answer 201).

import { HttpCode, Post as NestPost, applyDecorators } from "@nestjs/common";

export { Get } from "@nestjs/common";

/** A POST route, answering 200. */
export const Post = (path: string) => applyDecorators(NestPost(path), HttpCode(200));
