from rest_framework import serializers
from django.contrib.auth.models import User
from .models import FriendRequest, FriendShipmodel, Conversation, Message
from rest_framework.relations import PrimaryKeyRelatedField

class UserSerializer(serializers.ModelSerializer):

    class Meta:
        model = User
        fields = ["username", "email", "password"]

        extra_kwargs = {
            "password": {"write_only": True}
        }

    def create(self, validated_data):

        user = User.objects.create_user(
            username=validated_data["username"],
            email=validated_data["email"],
            password=validated_data["password"]
        )

        return user
class FriendRequestSerializer(serializers.ModelSerializer):
    sender=PrimaryKeyRelatedField(queryset=User.objects.all())
    receiver=PrimaryKeyRelatedField(queryset=User.objects.all())

    class Meta:
        model = FriendRequest
        fields = ["sender", "receiver", "status", "sent_at"]
class FriendShipmodelSerializer(serializers.ModelSerializer):
    user1=PrimaryKeyRelatedField(queryset=User.objects.all())
    user2=PrimaryKeyRelatedField(queryset=User.objects.all())

    class Meta:
        model = FriendShipmodel
        fields = ["user1", "user2", "created_at"]
class ConversationSerializer(serializers.ModelSerializer):
    participants=PrimaryKeyRelatedField(queryset=User.objects.all(), many=True)

    class Meta:
        model = Conversation
        fields = ["participants", "created_at"]
        read_only_fields = ["created_at"]