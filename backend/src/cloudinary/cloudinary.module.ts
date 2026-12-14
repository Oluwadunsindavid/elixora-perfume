import { Module } from '@nestjs/common';

import { CloudinaryService } from './cloudinary.service';

@Module({
  providers: [CloudinaryService],
  exports: [CloudinaryService],
})
export class CloudinaryModule {}
// The image upload controller will be completed alongside the admin image-management workflow in Part 2, so we can integrate upload, product creation and product editing coherently.