-- AddForeignKey
ALTER TABLE "Tenant" ADD CONSTRAINT "Tenant_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
