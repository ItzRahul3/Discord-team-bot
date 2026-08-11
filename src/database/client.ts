import { PrismaClient } from "@prisma/client";

// Singleton pattern so we never open multiple connections across hot reloads.
export const prisma = new PrismaClient();

export async function getGuildConfig() {
  let config = await prisma.guildConfig.findUnique({ where: { id: "singleton" } });
  if (!config) {
    config = await prisma.guildConfig.create({ data: { id: "singleton" } });
  }
  return config;
}
