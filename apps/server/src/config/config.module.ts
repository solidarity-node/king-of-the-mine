// The settings, given to every module.

import { Global, Module } from "@nestjs/common";
import { Config } from "./config.ts";

@Global()
@Module({ providers: [Config], exports: [Config] })
export class ConfigModule {}
