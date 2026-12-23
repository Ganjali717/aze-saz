package storage

import (
	"context"
	"fmt"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
)

// Part is one stored part of a multipart upload.
type Part struct {
	N    int // from 1
	Size int64
	ETag string
}

// Multipart is a store that takes objects in parts, sent by the browser to
// presigned URLs. ErrNotFound: the upload is finished, aborted or expired.
type Multipart interface {
	Store
	CreateMultipart(ctx context.Context, bucket, key string) (uploadID string, err error)
	PresignPart(ctx context.Context, bucket, key, uploadID string, n int, ttl time.Duration) (string, error)
	ListParts(ctx context.Context, bucket, key, uploadID string) ([]Part, error) // by number
	CompleteMultipart(ctx context.Context, bucket, key, uploadID string, parts []Part) error
	AbortMultipart(ctx context.Context, bucket, key, uploadID string) error
	// SetUploadCORS allows PUT from the given origins (development only;
	// staging and production: infra/cloudflare/r2/quarantine-cors.json).
	SetUploadCORS(ctx context.Context, bucket string, origins []string) error
}

var _ Multipart = (*S3)(nil)

func multipartErr(what, bucket, key string, err error) error {
	if err == nil {
		return nil
	}
	if isNotFound(err) {
		return ErrNotFound
	}
	return fmt.Errorf("storage: %s %s/%s: %w", what, bucket, key, err)
}

func (s *S3) CreateMultipart(ctx context.Context, bucket, key string) (string, error) {
	out, err := s.client.CreateMultipartUpload(ctx, &s3.CreateMultipartUploadInput{Bucket: aws.String(bucket), Key: aws.String(key),
		ContentType: aws.String("application/octet-stream")})
	if err != nil {
		return "", multipartErr("create upload", bucket, key, err)
	}
	return aws.ToString(out.UploadId), nil
}

func (s *S3) PresignPart(ctx context.Context, bucket, key, uploadID string, n int, ttl time.Duration) (string, error) {
	req, err := s.browser.PresignUploadPart(ctx, &s3.UploadPartInput{Bucket: aws.String(bucket), Key: aws.String(key),
		UploadId: aws.String(uploadID), PartNumber: aws.Int32(int32(n))}, s3.WithPresignExpires(ttl)) // #nosec G115 -- 1…41, uploads.PartLen
	if err != nil {
		return "", multipartErr("presign part", bucket, key, err)
	}
	return req.URL, nil
}

func (s *S3) ListParts(ctx context.Context, bucket, key, uploadID string) ([]Part, error) {
	var out []Part
	pages := s3.NewListPartsPaginator(s.client, &s3.ListPartsInput{Bucket: aws.String(bucket), Key: aws.String(key), UploadId: aws.String(uploadID)})
	for pages.HasMorePages() {
		page, err := pages.NextPage(ctx)
		if err != nil {
			return nil, multipartErr("list parts", bucket, key, err)
		}
		for _, p := range page.Parts {
			out = append(out, Part{N: int(aws.ToInt32(p.PartNumber)), Size: aws.ToInt64(p.Size), ETag: aws.ToString(p.ETag)})
		}
	}
	return out, nil
}

func (s *S3) CompleteMultipart(ctx context.Context, bucket, key, uploadID string, parts []Part) error {
	list := make([]types.CompletedPart, len(parts))
	for i, p := range parts {
		list[i] = types.CompletedPart{PartNumber: aws.Int32(int32(p.N)), ETag: aws.String(p.ETag)} // #nosec G115 -- as listed by the store
	}
	_, err := s.client.CompleteMultipartUpload(ctx, &s3.CompleteMultipartUploadInput{Bucket: aws.String(bucket), Key: aws.String(key),
		UploadId: aws.String(uploadID), MultipartUpload: &types.CompletedMultipartUpload{Parts: list}})
	return multipartErr("complete upload", bucket, key, err)
}

func (s *S3) AbortMultipart(ctx context.Context, bucket, key, uploadID string) error {
	_, err := s.client.AbortMultipartUpload(ctx, &s3.AbortMultipartUploadInput{Bucket: aws.String(bucket), Key: aws.String(key), UploadId: aws.String(uploadID)})
	return multipartErr("abort upload", bucket, key, err)
}

func (s *S3) SetUploadCORS(ctx context.Context, bucket string, origins []string) error {
	_, err := s.client.PutBucketCors(ctx, &s3.PutBucketCorsInput{
		Bucket: aws.String(bucket),
		CORSConfiguration: &types.CORSConfiguration{CORSRules: []types.CORSRule{{
			AllowedOrigins: origins,
			AllowedMethods: []string{"PUT"},
			AllowedHeaders: []string{"content-type", "content-md5"},
			ExposeHeaders:  []string{"ETag"},
			MaxAgeSeconds:  aws.Int32(3600),
		}}},
	})
	return multipartErr("cors", bucket, "", err)
}
