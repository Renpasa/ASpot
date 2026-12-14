CREATE TABLE "SpotLike" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "photo_spot_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpotLike_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Comment" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "photo_spot_id" INTEGER NOT NULL,
    "content" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SpotLike_user_id_photo_spot_id_key" ON "SpotLike"("user_id", "photo_spot_id");
CREATE INDEX "SpotLike_photo_spot_id_idx" ON "SpotLike"("photo_spot_id");
CREATE INDEX "Comment_photo_spot_id_id_idx" ON "Comment"("photo_spot_id", "id");
CREATE INDEX "Comment_user_id_idx" ON "Comment"("user_id");

ALTER TABLE "SpotLike" ADD CONSTRAINT "SpotLike_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SpotLike" ADD CONSTRAINT "SpotLike_photo_spot_id_fkey"
    FOREIGN KEY ("photo_spot_id") REFERENCES "PhotoSpot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_photo_spot_id_fkey"
    FOREIGN KEY ("photo_spot_id") REFERENCES "PhotoSpot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
